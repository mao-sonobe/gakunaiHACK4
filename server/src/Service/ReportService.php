<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReportRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/** 不適切なレビューの通報と、運営の対応（FR-RV-10、FR-AD-03） */
final class ReportService
{
    public const REASONS = ['abuse', 'spam', 'personal_info', 'other'];

    public function __construct(
        private ReportRepository $reports,
        private ReviewRepository $reviews,
        private ProjectRepository $projects,
        private UserRepository $users,
        private UnlockService $unlock,
        private ReviewPresenter $presenter,
        private NotificationService $notifications,
        private Config $config,
        private Clock $clock,
    ) {
    }

    /**
     * POST /reviews/{id}/reports。本文を読める人（その作品の作者で解放済み、または運営）だけ。自分のレビューは通報できない
     * @param array<string, mixed> $user @param array<string, mixed> $b @return array{id: string}
     */
    public function report(int $reviewId, array $user, array $b): array
    {
        $review = $this->reviews->findById($reviewId);
        if ($review === null || $review['status'] !== 'submitted' || !$this->canSee($review, $user)) {
            throw HttpException::notFound();
        }
        if ((int)$review['reviewer_id'] === (int)$user['id']) {
            throw HttpException::forbidden('自分のレビューは通報できません');
        }
        $reason = (string)($b['reason'] ?? '');
        $detail = trim((string)($b['detail'] ?? ''));
        $max = (int)$this->config->get('limits.report_detail_max', 500);
        $errors = [];
        if (!in_array($reason, self::REASONS, true)) {
            $errors['reason'] = '理由を選んでください';
        }
        if (mb_strlen($detail) > $max) {
            $errors['detail'] = "{$max}字以内で書いてください";
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        if ($this->reports->hasOpen($reviewId, (int)$user['id'])) {
            throw new HttpException(409, 'conflict', 'このレビューはもう通報しています。運営の確認をお待ちください');
        }
        $id = $this->reports->create($reviewId, (int)$user['id'], $reason, $detail === '' ? null : $detail);
        $project = $this->projects->findById((int)$review['project_id']);
        $this->notifications->notify($this->reports->adminIds(), 'admin.report', [
            'report_id' => (string)$id,
            'review_id' => (string)$reviewId,
            'project_slug' => $project['slug'] ?? '',
            'project_title' => $project['title'] ?? '',
            'reason' => $reason,
        ]);
        return ['id' => (string)$id];
    }

    /** GET /admin/reports（status=open が既定、resolved で対応済み） @param array<string, string> $query @return list<array<string, mixed>> */
    public function listForAdmin(array $admin, array $query): array
    {
        $rows = $this->reports->list(($query['status'] ?? 'open') !== 'resolved', (int)($query['limit'] ?? 50));
        $out = [];
        foreach ($rows as $r) {
            $review = $this->reviews->findById((int)$r['review_id']);
            $project = $review === null ? null : $this->projects->findById((int)$review['project_id']);
            $out[] = [
                'id' => (string)$r['id'],
                'reason' => $r['reason'],
                'detail' => $r['detail'],
                'created_at' => Time::iso($r['created_at']),
                'reporter' => ['id' => (string)$r['reporter_id'], 'display_name' => $r['reporter_name']],
                'resolved_at' => Time::iso($r['resolved_at']),
                'resolution' => $r['resolution'],
                'report_count' => (int)$r['report_count'],
                'project' => $project === null ? null : ['slug' => $project['slug'], 'title' => $project['title']],
                'review' => $review === null ? null : $this->presenter->forAdmin($review, $admin),
            ];
        }
        return $out;
    }

    /**
     * PATCH /admin/reports/{id}：hidden（非表示にする）か kept（そのまま残す）。そのレビューへの未対応の通報をまとめて閉じる
     * @param array<string, mixed> $admin @param array<string, mixed> $b @return array<string, mixed>
     */
    public function resolve(int $reportId, array $admin, array $b): array
    {
        $resolution = (string)($b['resolution'] ?? '');
        if (!in_array($resolution, ['hidden', 'kept'], true)) {
            throw HttpException::validation(['resolution' => 'hidden か kept を選んでください']);
        }
        $report = $this->reports->find($reportId) ?? throw HttpException::notFound();
        $reviewId = (int)$report['review_id'];
        $this->reports->transaction(function () use ($reviewId, $admin, $resolution, $reportId): void {
            $this->reports->resolveOpenForReview($reviewId, (int)$admin['id'], $resolution, $this->now());
            if ($resolution === 'hidden') {
                $this->changeStatus($reviewId, 'hidden');
            }
            $this->reports->audit((int)$admin['id'], 'report.resolve', 'review_report', $reportId, ['review_id' => $reviewId, 'resolution' => $resolution]);
        });
        return ['id' => (string)$reportId, 'resolution' => $resolution, 'review_status' => $this->reviews->findById($reviewId)['status'] ?? null];
    }

    /** PATCH /admin/reviews/{id}：非表示にした（またはする）レビューを戻す・隠す @param array<string, mixed> $admin @param array<string, mixed> $b @return array<string, mixed> */
    public function setReviewStatus(int $reviewId, array $admin, array $b): array
    {
        $status = (string)($b['status'] ?? '');
        if (!in_array($status, ['submitted', 'hidden'], true)) {
            throw HttpException::validation(['status' => 'submitted か hidden を選んでください']);
        }
        $review = $this->reviews->findById($reviewId);
        if ($review === null || $review['status'] === 'draft') {
            throw HttpException::notFound();
        }
        $this->reports->transaction(function () use ($reviewId, $status, $admin, $review): void {
            $this->changeStatus($reviewId, $status);
            $this->reports->audit((int)$admin['id'], 'review.status', 'review', $reviewId, ['from' => $review['status'], 'to' => $status]);
        });
        return ['id' => (string)$reviewId, 'status' => $status];
    }

    /** 状態を変え、作品のレビュー数を合わせる。すでに解放されたものは解放のまま（docs/08_business_rules.md の1.6） */
    private function changeStatus(int $reviewId, string $to): void
    {
        $review = $this->reviews->findById($reviewId) ?? throw HttpException::notFound();
        if ($review['status'] === $to) {
            return;
        }
        $this->reviews->setStatus($reviewId, $to);
        $this->reviews->adjustReviewCount((int)$review['project_id'], $to === 'hidden' ? -1 : 1);
    }

    /** @param array<string, mixed> $review @param array<string, mixed> $user */
    private function canSee(array $review, array $user): bool
    {
        if (($user['role'] ?? '') === 'admin') {
            return true;
        }
        $projectId = (int)$review['project_id'];
        return $this->projects->memberRole($projectId, (int)$user['id']) !== null
            && $this->unlock->canRead($review, $this->unlock->state($projectId));
    }

    private function now(): string
    {
        return $this->clock->now()->format('Y-m-d H:i:s.v');
    }
}
