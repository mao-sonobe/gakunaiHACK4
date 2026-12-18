<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\FeedbackRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * レビューを書いた人へのお返し（#32）：更新ログで「あなたのレビューで直りました」を届け、「役に立った」と対応状況を付け、実績を見せる。
 * 作者が操作できるのは、読める（解放済みの）レビューだけ（UnlockService::canRead()）
 */
final class FeedbackService
{
    private const AUTHOR_STATUSES = ['none', 'planned', 'done', 'wontfix'];

    public function __construct(
        private FeedbackRepository $feedback,
        private ReviewRepository $reviews,
        private ProjectRepository $projects,
        private UnlockService $unlock,
        private NotificationService $notifications,
        private Config $config,
        private Clock $clock,
        private ?\Fbp\Repository\UpdateLogDraftRepository $drafts = null,
    ) {
    }

    /**
     * POST /projects/{slug}/update-logs（FR-UP-01、FR-UP-02）
     * @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed>
     */
    public function postUpdateLog(string $slug, array $user, array $b): array
    {
        $project = $this->authorProject($slug, $user);
        $title = trim((string)($b['title'] ?? ''));
        $body = trim((string)($b['body'] ?? ''));
        $url = trim((string)($b['change_url'] ?? ''));
        $bodyMax = $this->config->int('limits.update_log_body_max');
        $titleMax = $this->config->int('limits.update_log_title_max');
        $errors = [];
        if ($title === '' || mb_strlen($title) > $titleMax) {
            $errors['title'] = "タイトルは1〜{$titleMax}字で書いてください";
        }
        if ($body === '' || mb_strlen($body) > $bodyMax) {
            $errors['body'] = "本文は1〜{$bodyMax}字で書いてください";
        }
        if ($url !== '' && (mb_strlen($url) > $this->config->int('limits.update_log_url_max') || !preg_match('#^https://#', $url) || filter_var($url, FILTER_VALIDATE_URL) === false)) {
            $errors['change_url'] = 'https:// で始まるURLにしてください';
        }
        $ids = array_values(array_unique(array_map('intval', array_filter((array)($b['review_ids'] ?? []), 'is_numeric'))));
        $state = $this->unlock->state((int)$project['id']);
        foreach ($ids as $rid) {
            $r = $this->reviews->findById($rid);
            if ($r === null || (int)$r['project_id'] !== (int)$project['id'] || !$this->unlock->canRead($r, $state)) {
                $errors['review_ids'] = '選べるのは、この作品の読めるレビューだけです';
                break;
            }
        }
        // もとにした付箋（AIと直したときなど）。読める付箋だけ。付箋のレビューも知らせる相手に足す
        $pinIds = array_values(array_unique(array_map('intval', array_filter((array)($b['pin_ids'] ?? []), 'is_numeric'))));
        foreach ($pinIds as $pid) {
            $pin = $this->reviews->findPinWithReview($pid);
            $r = $pin === null ? null : $this->reviews->findById((int)$pin['review_id']);
            if ($r === null || (int)$r['project_id'] !== (int)$project['id'] || !$this->unlock->canRead($r, $state)) {
                $errors['pin_ids'] = '選べるのは、この作品の読めるレビューの付箋だけです';
                break;
            }
            $ids[] = (int)$r['id'];
        }
        $ids = array_values(array_unique($ids));
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        $now = $this->clock->now()->format('Y-m-d H:i:s.v');
        // 選ばれたレビューを書いた人に「あなたのレビューをもとに更新されました」（メールあり）
        $reviewers = array_values(array_unique(array_map(fn (int $rid) => (int)$this->reviews->findById($rid)['reviewer_id'], $ids)));
        // 知らせるところまで1つのトランザクションにする（更新ログだけ残ると、送り直したときに2件になる）
        $logId = $this->feedback->transaction(function () use ($project, $user, $title, $body, $url, $now, $ids, $pinIds, $reviewers): int {
            $logId = $this->feedback->createUpdateLog((int)$project['id'], (int)$user['id'], $title, $body, $url === '' ? null : $url, $now);
            $this->feedback->linkReviews($logId, $ids);
            $this->feedback->linkPins($logId, $pinIds);
            $this->feedback->markPinsFixed($pinIds, $now);
            $this->feedback->setAuthorStatus($ids, 'done');
            $this->notifications->notify($reviewers, 'update_log.published', [
                'project_slug' => $project['slug'],
                'project_title' => $project['title'],
                'update_log_id' => (string)$logId,
                'title' => $title,
            ]);
            return $logId;
        });
        // AIの下書きから公開したときは、その下書きを消す（docs/04_api.md）
        $draftId = (int)($b['draft_id'] ?? 0);
        if ($draftId > 0 && $this->drafts !== null) {
            $d = $this->drafts->find($draftId);
            if ($d !== null && (int)$d['project_id'] === (int)$project['id']) {
                $this->drafts->delete($draftId);
            }
        }
        return ['id' => (string)$logId, 'notified_reviewers' => count($reviewers)];
    }

    /** GET /projects/{slug}/update-logs（だれでも。非公開の作品はメンバーだけ） @param array<string, mixed>|null $viewer @return list<array<string, mixed>> */
    public function updateLogs(string $slug, ?array $viewer): array
    {
        $project = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        $isMember = $viewer !== null && $this->projects->memberRole((int)$project['id'], (int)$viewer['id']) !== null;
        if ($project['visibility'] !== 'public' && !$isMember) {
            throw HttpException::notFound();
        }
        // どのレビューを選んだかは、作品のメンバーにだけ返す
        $reviewIds = $isMember ? $this->feedback->reviewIdsByLog((int)$project['id']) : [];
        return array_map(static fn ($l) => [
            'id' => (string)$l['id'],
            'title' => $l['title'],
            'body' => $l['body'],
            'change_url' => $l['change_url'],
            'author' => ['id' => (string)$l['author_id'], 'display_name' => $l['author_name']],
            'review_count' => (int)$l['review_count'],
            'published_at' => Time::iso($l['published_at']),
            'created_at' => Time::iso($l['published_at']),
            'review_ids' => $reviewIds[(int)$l['id']] ?? [],
        ], $this->feedback->updateLogs((int)$project['id']));
    }

    /** PUT・DELETE /reviews/{id}/helpful（FR-RV-08）。初めて付けたときだけ、書いた人に知らせる @param array<string, mixed> $user */
    public function setHelpful(int $reviewId, array $user, bool $on): array
    {
        [$review, $project] = $this->readableByAuthor($reviewId, $user);
        if ($on) {
            $this->feedback->transaction(function () use ($reviewId, $review, $project, $user): void {
                // 外してから付け直しただけなら、もう知らせない
                if ($this->feedback->addHelpful($reviewId, (int)$user['id'])
                    && !$this->feedback->helpfulNotified((int)$review['reviewer_id'], $reviewId, (int)$user['id'])) {
                    $this->notifications->notify([(int)$review['reviewer_id']], 'review.helpful', [
                        'project_slug' => $project['slug'],
                        'project_title' => $project['title'],
                        'review_id' => (string)$reviewId,
                        'by_user_id' => (string)$user['id'],
                    ]);
                }
            });
        } else {
            $this->feedback->removeHelpful($reviewId, (int)$user['id']);
        }
        return ['id' => (string)$reviewId, 'helpful' => $on];
    }

    /** PATCH /reviews/{id}/author-status（FR-RV-09） @param array<string, mixed> $user @param array<string, mixed> $b */
    public function setAuthorStatus(int $reviewId, array $user, array $b): array
    {
        $status = (string)($b['author_status'] ?? '');
        if (!in_array($status, self::AUTHOR_STATUSES, true)) {
            throw HttpException::validation(['author_status' => 'none・planned・done・wontfixのどれかにしてください']);
        }
        $this->readableByAuthor($reviewId, $user);
        $this->feedback->setAuthorStatus([$reviewId], $status);
        return ['id' => (string)$reviewId, 'author_status' => $status];
    }

    /** PUT・DELETE /pins/{id}/fixed：付箋ごとの「直した」の印。読めるレビューの付箋だけ @param array<string, mixed> $user @return array<string, mixed> */
    public function setPinFixed(int $pinId, array $user, bool $on): array
    {
        $pin = $this->reviews->findPinWithReview($pinId) ?? throw HttpException::notFound();
        $this->readableByAuthor((int)$pin['review_id'], $user);
        $this->feedback->setPinFixed($pinId, $on ? $this->clock->now()->format('Y-m-d H:i:s.v') : null);
        return ['id' => (string)$pinId, 'fixed' => $on];
    }

    /**
     * GET /me/reviews：自分が書いたレビューと実績（S-12「あなたのレビューで直った作品」）
     * @param array<string, mixed> $user @return array{data: list<array<string, mixed>>, meta: array<string, int>}
     */
    public function myReviews(array $user): array
    {
        $rows = $this->feedback->writtenBy((int)$user['id']);
        $data = array_map(static fn ($r) => [
            'id' => (string)$r['id'],
            'project' => ['slug' => $r['slug'], 'title' => $r['title']],
            'submitted_at' => Time::iso($r['submitted_at']),
            'status' => $r['status'],
            'author_status' => $r['author_status'],
            'helpful_count' => (int)$r['helpful_count'],
            'helpful' => (int)$r['helpful_count'] > 0,
            'led_to_update' => (int)$r['update_count'] > 0,
        ], $rows);
        $visible = array_filter($data, static fn ($r) => $r['status'] === 'submitted');
        return ['data' => $data, 'meta' => [
            'written' => count($visible),
            'helpful' => count(array_filter($visible, static fn ($r) => $r['helpful_count'] > 0)),
            'led_to_update' => count(array_filter($visible, static fn ($r) => $r['led_to_update'])),
            'improved_projects' => count(array_unique(array_map(static fn ($r) => $r['project']['slug'], array_filter($visible, static fn ($r) => $r['led_to_update'])))),
        ]];
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    private function authorProject(string $slug, array $user): array
    {
        $project = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        $role = $this->projects->memberRole((int)$project['id'], (int)$user['id']);
        if ($role === null) {
            throw $project['visibility'] === 'public' ? HttpException::forbidden('作品のメンバーだけが書けます') : HttpException::notFound();
        }
        return $project;
    }

    /** 作者が読めるレビューだけ。読めないものは存在も見せない @param array<string, mixed> $user @return array{0: array<string, mixed>, 1: array<string, mixed>} */
    private function readableByAuthor(int $reviewId, array $user): array
    {
        $review = $this->reviews->findById($reviewId);
        $project = $review === null ? null : $this->projects->findById((int)$review['project_id']);
        if ($review === null || $project === null
            || $this->projects->memberRole((int)$project['id'], (int)$user['id']) === null
            || !$this->unlock->canRead($review, $this->unlock->state((int)$project['id']))) {
            throw HttpException::notFound();
        }
        return [$review, $project];
    }
}
