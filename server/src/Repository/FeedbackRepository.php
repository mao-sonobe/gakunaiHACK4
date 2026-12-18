<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 更新ログ、「役に立った」、対応状況、書いた人の実績（docs/03_database.mdの3.7、3.9、3.15） */
final class FeedbackRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function transaction(callable $fn): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $r = $fn();
            $this->pdo->commit();
            return $r;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public function createUpdateLog(int $projectId, int $authorId, string $title, string $body, ?string $changeUrl, string $at): int
    {
        $this->pdo->prepare('INSERT INTO update_logs (project_id, author_id, title, body, change_url, published_at) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$projectId, $authorId, $title, $body, $changeUrl, $at]);
        $id = (int)$this->pdo->lastInsertId();
        $this->pdo->prepare('UPDATE projects SET last_update_log_at = ? WHERE id = ?')->execute([$at, $projectId]);
        return $id;
    }

    /** 更新ログの下書き（docs/03_database.mdの3.15b） @param list<int> $reviewIds */
    public function createDraft(int $projectId, int $authorId, string $title, string $body, ?string $changeUrl, array $reviewIds, string $source, string $at): int
    {
        $this->pdo->prepare('INSERT INTO update_log_drafts (project_id, author_id, title, body, change_url, review_ids, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$projectId, $authorId, $title, $body, $changeUrl, implode(',', $reviewIds), $source, $at]);
        return (int)$this->pdo->lastInsertId();
    }

    public function countDrafts(int $projectId): int
    {
        $st = $this->pdo->prepare('SELECT COUNT(*) FROM update_log_drafts WHERE project_id = ?');
        $st->execute([$projectId]);
        return (int)$st->fetchColumn();
    }

    /** @return list<array<string, mixed>> */
    public function drafts(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT * FROM update_log_drafts WHERE project_id = ? ORDER BY created_at DESC, id DESC');
        $st->execute([$projectId]);
        return $st->fetchAll();
    }

    /** 消せたらtrue（ほかの作品の下書きは消さない） */
    public function deleteDraft(int $projectId, int $draftId): bool
    {
        $st = $this->pdo->prepare('DELETE FROM update_log_drafts WHERE id = ? AND project_id = ?');
        $st->execute([$draftId, $projectId]);
        return $st->rowCount() > 0;
    }

    /** @param list<int> $reviewIds */
    public function linkReviews(int $logId, array $reviewIds): void
    {
        $st = $this->pdo->prepare('INSERT IGNORE INTO update_log_reviews (update_log_id, review_id) VALUES (?, ?)');
        foreach ($reviewIds as $rid) {
            $st->execute([$logId, $rid]);
        }
    }

    /** @return list<array<string, mixed>> */
    public function updateLogs(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT l.*, u.display_name AS author_name,
                (SELECT COUNT(*) FROM update_log_reviews x WHERE x.update_log_id = l.id) AS review_count
            FROM update_logs l JOIN users u ON u.id = l.author_id WHERE l.project_id = ? ORDER BY l.published_at DESC, l.id DESC');
        $st->execute([$projectId]);
        return $st->fetchAll();
    }

    /** 更新ログごとの、選んだレビューのID @return array<int, list<string>> */
    public function reviewIdsByLog(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT x.update_log_id, x.review_id FROM update_log_reviews x JOIN update_logs l ON l.id = x.update_log_id WHERE l.project_id = ? ORDER BY x.review_id');
        $st->execute([$projectId]);
        $out = [];
        foreach ($st->fetchAll() as $r) {
            $out[(int)$r['update_log_id']][] = (string)$r['review_id'];
        }
        return $out;
    }

    /** @param list<int> $ids */
    public function setAuthorStatus(array $ids, string $status): void
    {
        if ($ids === []) {
            return;
        }
        $in = implode(',', array_fill(0, count($ids), '?'));
        $this->pdo->prepare("UPDATE reviews SET author_status = ? WHERE id IN ({$in})")->execute([$status, ...$ids]);
    }

    /** 付箋の「直した」の印。$at が null なら外す */
    public function setPinFixed(int $pinId, ?string $at): void
    {
        $this->pdo->prepare('UPDATE review_pins SET fixed_at = ? WHERE id = ?')->execute([$at, $pinId]);
    }

    /** 付けたらtrue（すでに付いていたらfalse） */
    public function addHelpful(int $reviewId, int $userId): bool
    {
        $st = $this->pdo->prepare('INSERT IGNORE INTO review_helpful (review_id, user_id) VALUES (?, ?)');
        $st->execute([$reviewId, $userId]);
        return $st->rowCount() > 0;
    }

    /** この人からこのレビューへの「役に立った」を、もう知らせたか */
    public function helpfulNotified(int $reviewerId, int $reviewId, int $byUserId): bool
    {
        $st = $this->pdo->prepare("SELECT 1 FROM notifications WHERE user_id = ? AND type = 'review.helpful'
            AND JSON_VALUE(payload, '$.review_id') = ? AND JSON_VALUE(payload, '$.by_user_id') = ? LIMIT 1");
        $st->execute([$reviewerId, (string)$reviewId, (string)$byUserId]);
        return (bool)$st->fetchColumn();
    }

    public function removeHelpful(int $reviewId, int $userId): void
    {
        $this->pdo->prepare('DELETE FROM review_helpful WHERE review_id = ? AND user_id = ?')->execute([$reviewId, $userId]);
    }

    /** 自分が書いた提出済みのレビュー（新しい順）と、役に立った数・更新ログに選ばれたか @return list<array<string, mixed>> */
    public function writtenBy(int $userId): array
    {
        $st = $this->pdo->prepare("SELECT r.id, r.submitted_at, r.author_status, r.status, p.slug, p.title,
                (SELECT COUNT(*) FROM review_helpful h WHERE h.review_id = r.id) AS helpful_count,
                (SELECT COUNT(*) FROM update_log_reviews x WHERE x.review_id = r.id) AS update_count
            FROM reviews r JOIN projects p ON p.id = r.project_id
            WHERE r.reviewer_id = ? AND r.status IN ('submitted', 'hidden') ORDER BY r.submitted_at DESC, r.id DESC");
        $st->execute([$userId]);
        return $st->fetchAll();
    }
}
