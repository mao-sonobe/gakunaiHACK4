<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

final class ReviewRepository
{
    /** 書いた人が変えてよい項目 */
    public const EDITABLE = ['stuck_point', 'good_point', 'one_fix', 'free_text', 'device_type', 'browser', 'is_anonymous'];

    public function __construct(private PDO $pdo)
    {
    }

    public function transaction(callable $fn): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $result = $fn();
            $this->pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM reviews WHERE id = ?');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    /** 行を押さえて、最新の状態を読む（トランザクションの中で呼ぶ） @return array<string, mixed>|null */
    public function lockById(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM reviews WHERE id = ? FOR UPDATE');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    /** @return array<string, mixed>|null */
    public function findDraft(int $projectId, int $reviewerId): ?array
    {
        $st = $this->pdo->prepare("SELECT * FROM reviews WHERE project_id = ? AND reviewer_id = ? AND status = 'draft' ORDER BY id LIMIT 1");
        $st->execute([$projectId, $reviewerId]);
        return $st->fetch() ?: null;
    }

    public function createDraft(int $projectId, int $reviewerId, bool $viaWidget): int
    {
        $this->pdo->prepare('INSERT INTO reviews (project_id, reviewer_id, via_widget) VALUES (?, ?, ?)')
            ->execute([$projectId, $reviewerId, $viaWidget ? 1 : 0]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @param array<string, mixed> $fields EDITABLEの項目だけ */
    public function updateFields(int $id, array $fields): void
    {
        $fields = array_intersect_key($fields, array_flip(self::EDITABLE));
        if ($fields === []) {
            return;
        }
        $sets = implode(', ', array_map(static fn ($k) => "`{$k}` = ?", array_keys($fields)));
        $this->pdo->prepare("UPDATE reviews SET {$sets} WHERE id = ?")->execute([...array_values($fields), $id]);
    }

    public function markViaWidget(int $id): void
    {
        $this->pdo->prepare('UPDATE reviews SET via_widget = 1 WHERE id = ?')->execute([$id]);
    }

    public function deleteDraft(int $id): void
    {
        $this->pdo->prepare("DELETE FROM reviews WHERE id = ? AND status = 'draft'")->execute([$id]);
    }

    /** 同じ人が同じ作品に、すでに提出したレビューがあるか */
    public function hasSubmittedFor(int $reviewerId, int $projectId, int $excludeId): bool
    {
        $st = $this->pdo->prepare("SELECT 1 FROM reviews WHERE reviewer_id = ? AND project_id = ? AND status IN ('submitted', 'hidden') AND id <> ? LIMIT 1");
        $st->execute([$reviewerId, $projectId, $excludeId]);
        return (bool)$st->fetchColumn();
    }

    public function countSubmittedSince(int $reviewerId, string $since): int
    {
        $st = $this->pdo->prepare("SELECT COUNT(*) FROM reviews WHERE reviewer_id = ? AND status <> 'draft' AND submitted_at >= ?");
        $st->execute([$reviewerId, $since]);
        return (int)$st->fetchColumn();
    }

    public function markSubmitted(int $id, string $submittedAt, string $editableUntil, bool $countsForCredit): void
    {
        $this->pdo->prepare("UPDATE reviews SET status = 'submitted', submitted_at = ?, editable_until = ?, counts_for_credit = ? WHERE id = ?")
            ->execute([$submittedAt, $editableUntil, $countsForCredit ? 1 : 0, $id]);
    }

    public function setStatus(int $id, string $status): void
    {
        $this->pdo->prepare('UPDATE reviews SET status = ? WHERE id = ?')->execute([$status, $id]);
    }

    public function adjustReviewCount(int $projectId, int $delta): void
    {
        $this->pdo->prepare('UPDATE projects SET review_count = GREATEST(0, CAST(review_count AS SIGNED) + ?) WHERE id = ?')->execute([$delta, $projectId]);
    }

    public function incrementReviewCount(int $projectId): void
    {
        $this->pdo->prepare('UPDATE projects SET review_count = review_count + 1 WHERE id = ?')->execute([$projectId]);
    }

    /** 同時に提出されても二重に解放しないよう、作品の行をロックする（docs/08_business_rules.mdの1.4） @param list<int> $projectIds */
    public function lockProjects(array $projectIds): void
    {
        $ids = array_values(array_unique(array_map('intval', $projectIds)));
        if ($ids === []) {
            return;
        }
        sort($ids);
        $in = implode(',', array_fill(0, count($ids), '?'));
        $this->pdo->prepare("SELECT id FROM projects WHERE id IN ({$in}) ORDER BY id FOR UPDATE")->execute($ids);
    }

    /** @return list<int> */
    public function projectIdsOfMember(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT project_id FROM project_members WHERE user_id = ? ORDER BY project_id');
        $st->execute([$userId]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    }

    /** @return list<int> */
    public function memberIds(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT user_id FROM project_members WHERE project_id = ? ORDER BY user_id');
        $st->execute([$projectId]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    }

    /** 提出済みのレビュー（古い順）と、書いた人の表示名 @return list<array<string, mixed>> */
    public function submittedForProject(int $projectId): array
    {
        $st = $this->pdo->prepare("SELECT r.*, u.display_name AS reviewer_name, u.affiliation AS reviewer_affiliation, u.deleted_at AS reviewer_deleted_at
            FROM reviews r JOIN users u ON u.id = r.reviewer_id
            WHERE r.project_id = ? AND r.status = 'submitted' ORDER BY r.submitted_at, r.id");
        $st->execute([$projectId]);
        return $st->fetchAll();
    }

    /** @param list<int> $reviewIds @return array<int, list<array<string, mixed>>> */
    public function pinsFor(array $reviewIds): array
    {
        if ($reviewIds === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($reviewIds), '?'));
        // AIの読み取り（docs/07_ai.mdの10章）も一緒に取る。返すかどうかはReviewPresenterが決める
        $st = $this->pdo->prepare("SELECT p.*, i.status AS insight_status, i.screen AS insight_screen, i.screen_key AS insight_screen_key,
                i.element AS insight_element, i.element_key AS insight_element_key, i.request AS insight_request,
                i.category AS insight_category, i.confidence AS insight_confidence
            FROM review_pins p LEFT JOIN pin_insights i ON i.pin_id = p.id
            WHERE p.review_id IN ({$in}) ORDER BY p.review_id, p.sort_order, p.id");
        $st->execute($reviewIds);
        $out = [];
        foreach ($st->fetchAll() as $p) {
            $out[(int)$p['review_id']][] = $p;
        }
        return $out;
    }

    /** 作者が「役に立った」を付けたレビュー @param list<int> $reviewIds @return array<int, true> */
    public function helpfulFor(array $reviewIds, int $projectId): array
    {
        if ($reviewIds === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($reviewIds), '?'));
        $st = $this->pdo->prepare("SELECT DISTINCT h.review_id FROM review_helpful h
            JOIN project_members m ON m.user_id = h.user_id AND m.project_id = ?
            WHERE h.review_id IN ({$in})");
        $st->execute([$projectId, ...$reviewIds]);
        return array_fill_keys(array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)), true);
    }

    /** 書いた人の画面に出す作品の情報 @return array{slug: string, title: string, deploy_url: string, thumbnail_url: ?string} */
    public function projectBrief(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT id, slug, title, deploy_url, thumbnail_path, thumbnail_checked_at FROM projects WHERE id = ?');
        $st->execute([$projectId]);
        $p = $st->fetch() ?: ['id' => 0, 'slug' => '', 'title' => '', 'deploy_url' => '', 'thumbnail_path' => null, 'thumbnail_checked_at' => null];
        return ['slug' => $p['slug'], 'title' => $p['title'], 'deploy_url' => $p['deploy_url'], 'thumbnail_url' => \Fbp\Service\ThumbnailService::urlFor($p)];
    }

    public function reviewerName(int $userId): string
    {
        $st = $this->pdo->prepare('SELECT display_name FROM users WHERE id = ?');
        $st->execute([$userId]);
        return (string)$st->fetchColumn();
    }

    /**
     * 写真のあるS-19の付箋（selectorが空）を、AIの読み取りの待ち行列に入れる（docs/07_ai.mdの10.1）
     * 提出のトランザクションの中で呼ぶ。同じ付箋は2回入れない
     */
    public function queuePinInsights(int $reviewId, int $projectId): int
    {
        $st = $this->pdo->prepare("INSERT IGNORE INTO pin_insights (pin_id, project_id, status)
            SELECT id, ?, 'queued' FROM review_pins
            WHERE review_id = ? AND selector = '' AND screenshot_path IS NOT NULL");
        $st->execute([$projectId, $reviewId]);
        return $st->rowCount();
    }

    /** @return array<string, mixed>|null */
    public function findPinWithReview(int $pinId): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM review_pins WHERE id = ?');
        $st->execute([$pinId]);
        return $st->fetch() ?: null;
    }

}
