<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 止まりそうな作品への通知（docs/08_business_rules.md の4.1）の対象を集める */
final class ReminderRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * 通知の対象になりうる作品。削除した作品と、運営アカウントが登録した作品（デモ用）を除く。
     * started_at は開始（ハッカソン作品で、参加したイベントの開催日があればその一番遅い日、なければ登録日）
     * @return list<array{id: int, slug: string, title: string, started_at: string, last_commit_at: string|null, last_update_log_at: string|null}>
     */
    public function projects(): array
    {
        $rows = $this->pdo->query("SELECT p.id, p.slug, p.title, p.last_commit_at, p.last_update_log_at,
                COALESCE(
                    CASE WHEN p.origin_type = 'hackathon' THEN
                        (SELECT MAX(e.held_at) FROM event_entries ee JOIN events e ON e.id = ee.event_id WHERE ee.project_id = p.id)
                    END,
                    p.created_at
                ) AS started_at
            FROM projects p
            JOIN users u ON u.id = p.created_by
            WHERE p.deleted_at IS NULL AND u.role <> 'admin'
            ORDER BY p.id")->fetchAll();
        return array_map(static fn (array $r): array => [
            'id' => (int)$r['id'],
            'slug' => (string)$r['slug'],
            'title' => (string)$r['title'],
            'started_at' => (string)$r['started_at'],
            'last_commit_at' => $r['last_commit_at'],
            'last_update_log_at' => $r['last_update_log_at'],
        ], $rows);
    }

    /** 作品ごとの、前に通知を送った日時（メンバーが何人いても作品ごとに1回と数える） @return array<int, string> 作品ID => 日時 */
    public function lastRemindedAt(): array
    {
        $st = $this->pdo->query("SELECT JSON_UNQUOTE(JSON_EXTRACT(payload, '$.project_id')) AS project_id, MAX(created_at) AS at
            FROM notifications WHERE type = 'project.reminder' GROUP BY JSON_UNQUOTE(JSON_EXTRACT(payload, '$.project_id'))");
        $out = [];
        foreach ($st->fetchAll() as $r) {
            if ($r['project_id'] !== null && ctype_digit((string)$r['project_id'])) {
                $out[(int)$r['project_id']] = (string)$r['at'];
            }
        }
        return $out;
    }

    /** 通知を送るメンバー（退会した人を除く） @return list<int> */
    public function memberIds(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT m.user_id FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = ? AND u.deleted_at IS NULL');
        $st->execute([$projectId]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    }
}
