<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/**
 * 運営ダッシュボード（S-17）の集計に使う行を読む（docs/10_analytics.mdの2.2、2.3、3章）。
 * 数える作品は、公開中で削除されていず、運営アカウントが登録したものでない作品（2.3の「数える対象」）
 */
final class DashboardRepository
{
    private const COUNTED = "p.visibility = 'public' AND p.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM users a WHERE a.id = p.created_by AND a.role = 'admin')";

    public function __construct(private PDO $pdo)
    {
    }

    /**
     * 数える作品。started_atは開始（ハッカソン作品で、参加したイベントの開催日があればその一番遅い日、なければ登録日）
     * @return list<array{id: int, origin: string, created_at: string, started_at: string}>
     */
    public function projects(): array
    {
        $rows = $this->pdo->query("SELECT p.id, p.origin_type, p.created_at,
                COALESCE(
                    CASE WHEN p.origin_type = 'hackathon' THEN
                        (SELECT MAX(e.held_at) FROM event_entries ee JOIN events e ON e.id = ee.event_id WHERE ee.project_id = p.id)
                    END,
                    p.created_at
                ) AS started_at
            FROM projects p WHERE " . self::COUNTED . ' ORDER BY p.id')->fetchAll();
        return array_map(static fn (array $r): array => [
            'id' => (int)$r['id'],
            'origin' => (string)$r['origin_type'],
            'created_at' => (string)$r['created_at'],
            'started_at' => (string)$r['started_at'],
        ], $rows);
    }

    /**
     * 作品の活動の日時。コミット（repo_snapshotsのlast_commit_at）と更新ログ（update_logsのpublished_at）
     * @return array<int, list<string>> 作品ID => 日時
     */
    public function activity(): array
    {
        $out = [];
        $rows = $this->pdo->query('SELECT DISTINCT s.project_id, s.last_commit_at AS at FROM repo_snapshots s JOIN projects p ON p.id = s.project_id
            WHERE s.last_commit_at IS NOT NULL AND ' . self::COUNTED . '
            UNION ALL
            SELECT u.project_id, u.published_at AS at FROM update_logs u JOIN projects p ON p.id = u.project_id WHERE ' . self::COUNTED)->fetchAll();
        foreach ($rows as $r) {
            $out[(int)$r['project_id']][] = (string)$r['at'];
        }
        return $out;
    }

    /** 提出済みのレビュー（下書きと非表示は数えない） @return array<int, list<array{submitted_at: string, reviewer_id: int}>> 作品ID => レビュー */
    public function reviews(): array
    {
        $out = [];
        $rows = $this->pdo->query("SELECT r.project_id, r.reviewer_id, r.submitted_at FROM reviews r JOIN projects p ON p.id = r.project_id
            WHERE r.status = 'submitted' AND r.submitted_at IS NOT NULL AND " . self::COUNTED)->fetchAll();
        foreach ($rows as $r) {
            $out[(int)$r['project_id']][] = ['submitted_at' => (string)$r['submitted_at'], 'reviewer_id' => (int)$r['reviewer_id']];
        }
        return $out;
    }

    /** レビューにひも付けた更新ログ（update_log_reviews）が1件以上ある作品 @return array<int, true> */
    public function linkedUpdateProjects(): array
    {
        $rows = $this->pdo->query('SELECT DISTINCT u.project_id FROM update_logs u JOIN update_log_reviews ur ON ur.update_log_id = u.id
            JOIN projects p ON p.id = u.project_id WHERE ' . self::COUNTED)->fetchAll(PDO::FETCH_COLUMN);
        return array_fill_keys(array_map('intval', $rows), true);
    }

    /** $sinceより後にレビューを提出した人の数と、退会していない一般のユーザーの数 @return array{reviewers: int, members: int} */
    public function reviewerShare(string $since): array
    {
        $st = $this->pdo->prepare("SELECT COUNT(DISTINCT r.reviewer_id) FROM reviews r JOIN users u ON u.id = r.reviewer_id
            WHERE r.status = 'submitted' AND r.submitted_at > ? AND u.role = 'member' AND u.deleted_at IS NULL");
        $st->execute([$since]);
        $reviewers = (int)$st->fetchColumn();
        $members = (int)$this->pdo->query("SELECT COUNT(*) FROM users WHERE role = 'member' AND deleted_at IS NULL")->fetchColumn();
        return ['reviewers' => $reviewers, 'members' => $members];
    }

    /** 解放済み（review_unlocksに行がある）の提出済みレビューと、そのうち「役に立った」が付いたもの @return array{unlocked: int, helpful: int} */
    public function helpful(): array
    {
        $r = $this->pdo->query("SELECT COUNT(*) AS unlocked, COALESCE(SUM(EXISTS (SELECT 1 FROM review_helpful h WHERE h.review_id = r.id)), 0) AS helpful
            FROM reviews r JOIN review_unlocks ul ON ul.review_id = r.id JOIN projects p ON p.id = r.project_id
            WHERE r.status = 'submitted' AND " . self::COUNTED)->fetch();
        return ['unlocked' => (int)$r['unlocked'], 'helpful' => (int)$r['helpful']];
    }

    /**
     * チーム（数える作品）ごとに、メンバーがメンバーになったあとに、ほかの作品に提出したレビュー（2.3の2の内訳）
     * @return array<string, list<array{submitted_at: string, counts_for_credit: bool}>> 作品ID => レビュー
     */
    public function teamReviews(): array
    {
        $out = [];
        $rows = $this->pdo->query("SELECT m.project_id, r.submitted_at, r.counts_for_credit FROM project_members m
            JOIN projects p ON p.id = m.project_id
            JOIN reviews r ON r.reviewer_id = m.user_id AND r.project_id <> m.project_id AND r.status = 'submitted' AND r.submitted_at >= m.joined_at
            WHERE " . self::COUNTED)->fetchAll();
        foreach ($rows as $r) {
            $out[(string)$r['project_id']][] = ['submitted_at' => (string)$r['submitted_at'], 'counts_for_credit' => (bool)$r['counts_for_credit']];
        }
        return $out;
    }
}
