<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 通報と運営の操作記録（docs/03_database.md の3.9、3.19） */
final class ReportRepository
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

    public function hasOpen(int $reviewId, int $reporterId): bool
    {
        $st = $this->pdo->prepare('SELECT 1 FROM review_reports WHERE review_id = ? AND reporter_id = ? AND resolved_at IS NULL');
        $st->execute([$reviewId, $reporterId]);
        return (bool)$st->fetchColumn();
    }

    public function create(int $reviewId, int $reporterId, string $reason, ?string $detail): int
    {
        $this->pdo->prepare('INSERT INTO review_reports (review_id, reporter_id, reason, detail) VALUES (?, ?, ?, ?)')
            ->execute([$reviewId, $reporterId, $reason, $detail]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @return array<string, mixed>|null */
    public function find(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM review_reports WHERE id = ?');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    /** 新しい順。$open が true なら未対応だけ @return list<array<string, mixed>> */
    public function list(bool $open, int $limit): array
    {
        $st = $this->pdo->prepare('SELECT rr.*, u.display_name AS reporter_name,
                (SELECT COUNT(*) FROM review_reports x WHERE x.review_id = rr.review_id) AS report_count
            FROM review_reports rr JOIN users u ON u.id = rr.reporter_id
            WHERE rr.resolved_at IS ' . ($open ? 'NULL' : 'NOT NULL') . ' ORDER BY rr.id DESC LIMIT ' . max(1, min(100, $limit)));
        $st->execute();
        return $st->fetchAll();
    }

    /** そのレビューへの未対応の通報を、まとめて同じ対応で閉じる */
    public function resolveOpenForReview(int $reviewId, int $adminId, string $resolution, string $at): void
    {
        $this->pdo->prepare('UPDATE review_reports SET resolved_at = ?, resolved_by = ?, resolution = ? WHERE review_id = ? AND resolved_at IS NULL')
            ->execute([$at, $adminId, $resolution, $reviewId]);
    }

    /** @return list<int> */
    public function adminIds(): array
    {
        return array_map('intval', $this->pdo->query("SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL ORDER BY id")->fetchAll(PDO::FETCH_COLUMN));
    }

    /** @param array<string, mixed> $meta */
    public function audit(int $actorId, string $action, string $targetType, int $targetId, array $meta): void
    {
        $this->pdo->prepare('INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) VALUES (?, ?, ?, ?, ?)')
            ->execute([$actorId, $action, $targetType, $targetId, json_encode($meta, JSON_UNESCAPED_UNICODE)]);
    }
}
