<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/**
 * データタブの「レビューから分かること」で数えるレビューと付箋（docs/10_analytics.mdの2.1と6.1）。
 * 数えるのに要る列だけを読み、文（stuck_pointやcomment）は読まない
 */
final class ReviewInsightsRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * 下書きと提出済みのレビュー。期間の始まり（UTC）以降に作られたか提出されたもの。古い順
     * @return list<array<string, mixed>>
     */
    public function reviewsSince(int $projectId, ?string $from): array
    {
        $sql = "SELECT id, reviewer_id, status, device_type, created_at, submitted_at FROM reviews
            WHERE project_id = ? AND status IN ('draft', 'submitted')";
        $params = [$projectId];
        if ($from !== null) {
            $sql .= ' AND (created_at >= ? OR submitted_at >= ?)';
            array_push($params, $from, $from);
        }
        $st = $this->pdo->prepare($sql . ' ORDER BY created_at, id');
        $st->execute($params);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    }

    /**
     * 上のレビューに貼られた付箋の位置と時刻
     * @return list<array<string, mixed>>
     */
    public function pinsSince(int $projectId, ?string $from): array
    {
        $sql = "SELECT p.review_id, p.page_path, p.page_x, p.page_y, p.scroll_x, p.scroll_y, p.viewport_w, p.viewport_h, p.fixed_at, p.created_at
            FROM review_pins p JOIN reviews r ON r.id = p.review_id
            WHERE r.project_id = ? AND r.status IN ('draft', 'submitted')";
        $params = [$projectId];
        if ($from !== null) {
            $sql .= ' AND (r.created_at >= ? OR r.submitted_at >= ?)';
            array_push($params, $from, $from);
        }
        $st = $this->pdo->prepare($sql . ' ORDER BY p.id');
        $st->execute($params);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    }
}
