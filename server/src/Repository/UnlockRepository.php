<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** レビューの解放（docs/08_business_rules.mdの1章、review_unlocks） */
final class UnlockRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** 作品のクレジット：今のメンバーが他の作品に書いた、提出済みでcounts_for_credit=1のレビュー（古い順） @return list<int> */
    public function credits(int $projectId): array
    {
        $st = $this->pdo->prepare("SELECT r.id FROM reviews r
            JOIN project_members m ON m.user_id = r.reviewer_id AND m.project_id = ?
            WHERE r.status = 'submitted' AND r.counts_for_credit = 1 AND r.project_id <> ?
            ORDER BY r.submitted_at, r.id");
        $st->execute([$projectId, $projectId]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    }

    /** @return array<int, true> */
    public function unlockedIds(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT review_id FROM review_unlocks WHERE project_id = ?');
        $st->execute([$projectId]);
        return array_fill_keys(array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)), true);
    }

    /** その作品で使い終わったクレジット @return array<int, true> */
    public function usedCreditIds(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT credit_review_id FROM review_unlocks WHERE project_id = ? AND credit_review_id IS NOT NULL');
        $st->execute([$projectId]);
        return array_fill_keys(array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN)), true);
    }

    /** まだ解放されていない提出済みレビューのうち、いちばん古いもの */
    public function oldestLocked(int $projectId): ?int
    {
        $st = $this->pdo->prepare("SELECT r.id FROM reviews r LEFT JOIN review_unlocks u ON u.review_id = r.id
            WHERE r.project_id = ? AND r.status = 'submitted' AND u.review_id IS NULL
            ORDER BY r.submitted_at, r.id LIMIT 1");
        $st->execute([$projectId]);
        $id = $st->fetchColumn();
        return $id === false ? null : (int)$id;
    }

    /** 届いているレビューのうち、まだ解放されていないものを全部解放する */
    public function insertAll(int $projectId, string $reason): void
    {
        $this->pdo->prepare("INSERT IGNORE INTO review_unlocks (review_id, project_id, reason)
            SELECT r.id, r.project_id, ? FROM reviews r LEFT JOIN review_unlocks u ON u.review_id = r.id
            WHERE r.project_id = ? AND r.status = 'submitted' AND u.review_id IS NULL")->execute([$reason, $projectId]);
    }

    public function insert(int $reviewId, int $projectId, string $reason, ?int $creditReviewId): void
    {
        $this->pdo->prepare('INSERT IGNORE INTO review_unlocks (review_id, project_id, reason, credit_review_id) VALUES (?, ?, ?, ?)')
            ->execute([$reviewId, $projectId, $reason, $creditReviewId]);
    }
}
