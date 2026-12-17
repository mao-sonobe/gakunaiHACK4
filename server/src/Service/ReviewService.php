<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/** レビューの下書き・保存・提出（docs/04_api.md、docs/08_business_rules.mdの2章） */
final class ReviewService
{
    private const DEVICE_TYPES = ['pc', 'mobile', 'tablet', 'unknown'];

    public function __construct(
        private ReviewRepository $reviews,
        private ProjectRepository $projects,
        private UserRepository $users,
        private UnlockService $unlock,
        private ReviewPresenter $presenter,
        private SettingsRepository $settings,
        private Config $config,
        private Clock $clock,
        private NotificationService $notifications,
    ) {
    }

    /** 下書きを作る。同じ作品の下書きがあればそれを返す @param array<string, mixed> $user @return array<string, mixed> */
    public function startDraft(string $slug, array $user, bool $viaWidget = false): array
    {
        $project = $this->reviewableProject($slug, $user);
        $draft = $this->reviews->findDraft((int)$project['id'], (int)$user['id']);
        $id = $draft === null ? $this->reviews->createDraft((int)$project['id'], (int)$user['id'], $viaWidget) : (int)$draft['id'];
        return $this->presenter->forWriter($this->reviews->findById($id) ?? throw HttpException::notFound());
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    public function show(int $id, array $user): array
    {
        return $this->presenter->forWriter($this->ownReview($id, $user)) + ['rules' => [
            'one_fix_min' => (int)$this->settings->get('review.min_one_fix_chars', 20),
            'edit_hours' => (int)$this->settings->get('review.edit_hours', 24),
        ]];
    }

    /** 下書きの自動保存と、提出後24時間以内の編集 @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed> */
    public function update(int $id, array $user, array $b): array
    {
        $r = $this->ownReview($id, $user);
        if ($r['status'] === 'submitted') {
            if ($r['editable_until'] === null || $this->now() > $r['editable_until']) {
                throw new HttpException(409, 'conflict', '提出から時間がたったので、もう編集できません');
            }
        } elseif ($r['status'] !== 'draft') {
            throw HttpException::notFound();
        }
        $fields = $this->validateFields($b);
        // 提出後に必須の項目を消されないよう、提出済みなら、書き込む前に変えたあとの形で同じ検証をかける
        if ($r['status'] === 'submitted') {
            $this->validateForSubmit($fields + $r);
        }
        $this->reviews->updateFields($id, $fields);
        return $this->presenter->forWriter($this->reviews->findById($id) ?? throw HttpException::notFound());
    }

    /** @param array<string, mixed> $user */
    public function deleteDraft(int $id, array $user): void
    {
        $r = $this->ownReview($id, $user);
        if ($r['status'] !== 'draft') {
            throw new HttpException(409, 'conflict', '提出したレビューは消せません');
        }
        $this->reviews->deleteDraft($id);
    }

    /** 提出（docs/04_api.mdのPOST /reviews/{id}/submit） @param array<string, mixed> $user @return array<string, mixed> */
    public function submit(int $id, array $user): array
    {
        $projectId = (int)$this->ownReview($id, $user)['project_id'];
        $reviewerProjects = $this->reviews->projectIdsOfMember((int)$user['id']);
        $this->reviews->transaction(function () use ($id, $projectId, $user, $reviewerProjects): void {
            // 先に行を押さえてから確かめる。二度押しや同時の提出でも、1回だけ、1日の上限までしか通らない
            $this->users->lock((int)$user['id']);
            $this->reviews->lockProjects([$projectId, ...$reviewerProjects]);
            $r = $this->reviews->lockById($id) ?? throw HttpException::notFound();
            if ($r['status'] !== 'draft') {
                throw new HttpException(409, 'conflict', 'このレビューはもう提出されています');
            }
            $project = $this->projects->findById($projectId);
            if ($project === null || $project['visibility'] !== 'public') {
                throw new HttpException(409, 'conflict', 'この作品は今は公開されていないので、提出できません');
            }
            if ($this->projects->memberRole($projectId, (int)$user['id']) !== null) {
                throw HttpException::forbidden('自分の作品にはレビューを書けません');
            }
            $this->validateForSubmit($r);
            $max = $this->config->int('limits.review_submit_per_day');
            $since = $this->clock->now()->modify('-1 day')->format('Y-m-d H:i:s.v');
            if ($this->reviews->countSubmittedSince((int)$user['id'], $since) >= $max) {
                throw new HttpException(429, 'rate_limited', "レビューの提出は1日{$max}件までです", [], 3600);
            }
            $gotCredit = !$this->reviews->hasSubmittedFor((int)$user['id'], $projectId, $id);
            $now = $this->clock->now();
            $hours = (int)$this->settings->get('review.edit_hours', 24);
            $this->reviews->markSubmitted(
                $id,
                $now->format('Y-m-d H:i:s.v'),
                $now->modify("+{$hours} hours")->format('Y-m-d H:i:s.v'),
                $gotCredit,
            );
            $this->reviews->incrementReviewCount($projectId);
            $submitted = $this->reviews->findById($id) ?? $r;
            $unlocked = $this->unlock->afterSubmit($submitted, $user, $gotCredit, $reviewerProjects);
            // 作品のメンバー全員に「レビューが届いた」（docs/08_business_rules.mdの4章）
            $this->notifications->notify($this->reviews->memberIds($projectId), 'review.received', [
                'project_slug' => $project['slug'],
                'project_title' => $project['title'],
                'review_id' => (string)$id,
            ]);
            // 1対1方式で解放されたら、その作品のメンバーに知らせる（メールなし）
            foreach ($unlocked as $pid => $count) {
                $p = $this->projects->findById($pid);
                if ($p !== null) {
                    $this->notifications->notify($this->reviews->memberIds($pid), 'review.unlocked', [
                        'project_slug' => $p['slug'],
                        'project_title' => $p['title'],
                        'count' => $count,
                    ]);
                }
            }
        });
        return $this->presenter->forWriter($this->reviews->findById($id) ?? throw HttpException::notFound());
    }

    /** 作品のレビュー一覧。作者には解放の状態どおり、それ以外には冒頭だけ @param array<string, mixed>|null $viewer @return array{data: list<array<string, mixed>>, meta: array<string, mixed>} */
    public function listForProject(string $slug, ?array $viewer): array
    {
        $project = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        $role = $viewer === null ? null : $this->projects->memberRole((int)$project['id'], (int)$viewer['id']);
        if ($project['visibility'] !== 'public' && $role === null) {
            throw HttpException::notFound();
        }
        return $role === null ? $this->presenter->forVisitor($project) : $this->presenter->forAuthor($project);
    }

    /** 自分の作品ごとの解放状況（GET /me/unlock-status） @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function unlockStatus(array $user): array
    {
        $out = [];
        foreach ($this->reviews->projectIdsOfMember((int)$user['id']) as $pid) {
            $project = $this->projects->findById($pid);
            if ($project === null) {
                continue;
            }
            $meta = $this->presenter->forAuthor($project)['meta']['unlock'];
            $out[] = ['project_slug' => $project['slug'], 'project_title' => $project['title']] + $meta;
        }
        return $out;
    }

    /**
     * 付箋の画像を見てよいか。書いた本人か、作品の作者でそのレビューが解放されているときだけ（未解放の中身を画像から読ませない）
     * @param array<string, mixed>|null $user
     */
    public function pinScreenshotPath(int $pinId, ?array $user): string
    {
        $pin = $this->reviews->findPinWithReview($pinId);
        if ($pin === null || $user === null || $pin['screenshot_path'] === null) {
            throw HttpException::notFound();
        }
        $review = $this->reviews->findById((int)$pin['review_id']) ?? throw HttpException::notFound();
        if ((int)$review['reviewer_id'] === (int)$user['id'] && $review['status'] !== 'hidden') {
            return (string)$pin['screenshot_path'];
        }
        if ($this->projects->memberRole((int)$review['project_id'], (int)$user['id']) === null
            || !$this->unlock->canRead($review, $this->unlock->state((int)$review['project_id']))) {
            throw HttpException::notFound();
        }
        return (string)$pin['screenshot_path'];
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    private function reviewableProject(string $slug, array $user): array
    {
        $project = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        if ($project['visibility'] !== 'public') {
            throw HttpException::notFound();
        }
        if ($this->projects->memberRole((int)$project['id'], (int)$user['id']) !== null) {
            throw HttpException::forbidden('自分の作品にはレビューを書けません');
        }
        return $project;
    }

    /** 書いた本人のレビューだけ。他人のものは存在も見せない @param array<string, mixed> $user @return array<string, mixed> */
    private function ownReview(int $id, array $user): array
    {
        $r = $this->reviews->findById($id);
        if ($r === null || (int)$r['reviewer_id'] !== (int)$user['id'] || $r['status'] === 'hidden') {
            throw HttpException::notFound();
        }
        return $r;
    }

    /** @param array<string, mixed> $b @return array<string, mixed> */
    private function validateFields(array $b): array
    {
        $max = $this->config->int('limits.review_text_max');
        $fields = [];
        $errors = [];
        foreach (['stuck_point', 'good_point', 'one_fix', 'free_text'] as $k) {
            if (!array_key_exists($k, $b)) {
                continue;
            }
            $v = $b[$k] === null ? null : trim((string)$b[$k]);
            if ($v !== null && mb_strlen($v) > $max) {
                $errors[$k] = "{$max}字以内で書いてください";
            }
            $fields[$k] = $v === '' ? null : $v;
        }
        if (array_key_exists('device_type', $b)) {
            if (!in_array($b['device_type'], self::DEVICE_TYPES, true)) {
                $errors['device_type'] = '端末の種類が正しくありません';
            }
            $fields['device_type'] = $b['device_type'];
        }
        if (array_key_exists('browser', $b)) {
            $fields['browser'] = mb_substr(trim((string)$b['browser']), 0, 50) ?: null;
        }
        if (array_key_exists('is_anonymous', $b)) {
            $fields['is_anonymous'] = $b['is_anonymous'] ? 1 : 0;
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        return $fields;
    }

    /** one_fixが決まった字数以上、stuck_pointとgood_pointのどちらかが1字以上 @param array<string, mixed> $r */
    private function validateForSubmit(array $r): void
    {
        $min = (int)$this->settings->get('review.min_one_fix_chars', 20);
        $errors = [];
        if (mb_strlen(trim((string)$r['one_fix'])) < $min) {
            $errors['one_fix'] = "{$min}字以上で書いてください";
        }
        if (trim((string)$r['stuck_point']) === '' && trim((string)$r['good_point']) === '') {
            $errors['stuck_point'] = '詰まったところか良かったところの、どちらかを書いてください';
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
    }

    private function now(): string
    {
        return $this->clock->now()->format('Y-m-d H:i:s.v');
    }
}
