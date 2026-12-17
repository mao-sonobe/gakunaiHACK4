<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/**
 * 運営の書き出し（GET /admin/export/{table}、docs/10_analytics.mdの7章）に使う行を読む。
 * 書き出す作品は、削除していず、運営アカウントが登録したものでない作品
 */
final class ExportRepository
{
    private const COUNTED = "p.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM users a WHERE a.id = p.created_by AND a.role = 'admin')";

    public function __construct(private PDO $pdo)
    {
    }

    /**
     * 作品ごとの、開始の日時、出どころ、技術タグの数、メンバーの数。
     * started_at はハッカソン作品で、参加したイベントの開催日があればその一番遅い日、なければ登録日（3.1）
     * @return list<array{id: int, origin: string, started_at: string, tag_count: int, member_count: int}>
     */
    public function projects(): array
    {
        $rows = $this->pdo->query("SELECT p.id, p.origin_type,
                COALESCE(
                    CASE WHEN p.origin_type = 'hackathon' THEN
                        (SELECT MAX(e.held_at) FROM event_entries ee JOIN events e ON e.id = ee.event_id WHERE ee.project_id = p.id)
                    END,
                    p.created_at
                ) AS started_at,
                (SELECT COUNT(*) FROM project_tags t WHERE t.project_id = p.id) AS tag_count,
                (SELECT COUNT(*) FROM project_members m WHERE m.project_id = p.id) AS member_count
            FROM projects p WHERE " . self::COUNTED . ' ORDER BY p.id')->fetchAll();
        return array_map(static fn (array $r): array => [
            'id' => (int)$r['id'],
            'origin' => (string)$r['origin_type'],
            'started_at' => (string)$r['started_at'],
            'tag_count' => (int)$r['tag_count'],
            'member_count' => (int)$r['member_count'],
        ], $rows);
    }

    /** コミットの日時（repo_snapshotsで見えたlast_commit_at） @return array<int, list<string>> 作品ID => 日時 */
    public function commitTimes(): array
    {
        return $this->group('SELECT DISTINCT s.project_id, s.last_commit_at AS at FROM repo_snapshots s JOIN projects p ON p.id = s.project_id
            WHERE s.last_commit_at IS NOT NULL AND ' . self::COUNTED);
    }

    /** 更新ログを公開した日時 @return array<int, list<string>> */
    public function updateLogTimes(): array
    {
        return $this->group('SELECT u.project_id, u.published_at AS at FROM update_logs u JOIN projects p ON p.id = u.project_id WHERE ' . self::COUNTED);
    }

    /** 提出されたレビューを受け取った日時（下書きと非表示は除く） @return array<int, list<string>> */
    public function reviewTimes(): array
    {
        return $this->group("SELECT r.project_id, r.submitted_at AS at FROM reviews r JOIN projects p ON p.id = r.project_id
            WHERE r.status = 'submitted' AND r.submitted_at IS NOT NULL AND " . self::COUNTED);
    }

    /** @return array<int, list<string>> */
    private function group(string $sql): array
    {
        $out = [];
        foreach ($this->pdo->query($sql)->fetchAll() as $r) {
            $out[(int)$r['project_id']][] = (string)$r['at'];
        }
        return $out;
    }
}
