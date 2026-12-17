<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 行動ログ（docs/03_database.mdの3.12〜3.13、docs/06_widget.mdの5章） */
final class BehaviorRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @param callable(): int $fn */
    public function transaction(callable $fn): int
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

    /** セッションを作るか、最後に見た時刻を進める。レビュー中ならレビューと結びつける */
    public function upsertSession(int $projectId, string $uid, ?int $reviewId, string $device, int $vw, int $vh, string $now): int
    {
        $this->pdo->prepare('INSERT INTO behavior_sessions (project_id, session_uid, review_id, device_type, viewport_w, viewport_h, started_at, last_seen_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id), last_seen_at = VALUES(last_seen_at), review_id = COALESCE(review_id, VALUES(review_id))')
            ->execute([$projectId, $uid, $reviewId, $device, $vw, $vh, $now, $now]);
        return (int)$this->pdo->lastInsertId();
    }

    /** トランザクションの中で、行を押さえてから読む */
    public function lockEventCount(int $sessionId): int
    {
        $st = $this->pdo->prepare('SELECT event_count FROM behavior_sessions WHERE id = ? FOR UPDATE');
        $st->execute([$sessionId]);
        return (int)$st->fetchColumn();
    }

    /** まとめて1回のINSERTにする（docs/04_api.mdのPOST /widget/events） @param list<array<string, mixed>> $rows */
    public function insertEvents(int $projectId, int $sessionId, array $rows): void
    {
        if ($rows === []) {
            return;
        }
        $values = [];
        $params = [];
        foreach ($rows as $r) {
            $values[] = '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
            array_push($params, $projectId, $sessionId, $r['type'], $r['page_path'], $r['selector'], $r['x_ratio'], $r['y_ratio'],
                $r['scroll_depth'], $r['duration_ms'], $r['occurred_at']);
        }
        $this->pdo->prepare('INSERT INTO behavior_events (project_id, session_id, type, page_path, selector, x_ratio, y_ratio, scroll_depth, duration_ms, occurred_at)
            VALUES ' . implode(', ', $values))->execute($params);
    }

    public function bumpSession(int $sessionId, int $events, int $pageviews, string $now): void
    {
        $this->pdo->prepare('UPDATE behavior_sessions SET event_count = event_count + ?, page_count = page_count + ?, last_seen_at = ? WHERE id = ?')
            ->execute([$events, $pageviews, $now, $sessionId]);
    }

    /** 直近の画面ごとの集計（集計表ができるまでは生ログから） @return list<array<string, mixed>> */
    public function pageStats(int $projectId, int $days): array
    {
        $st = $this->pdo->prepare("SELECT e.page_path,
                COUNT(DISTINCT e.session_id) AS sessions,
                SUM(e.type = 'pageview') AS pageviews,
                ROUND(AVG(CASE WHEN e.type = 'leave' THEN e.duration_ms END) / 1000) AS avg_duration_sec,
                SUM(e.type = 'click') AS clicks
            FROM behavior_events e
            WHERE e.project_id = ? AND e.occurred_at >= (UTC_TIMESTAMP(3) - INTERVAL ? DAY)
            GROUP BY e.page_path ORDER BY sessions DESC LIMIT 50");
        $st->execute([$projectId, $days]);
        return array_map(static fn ($r) => [
            'path' => $r['page_path'],
            'sessions' => (int)$r['sessions'],
            'pageviews' => (int)$r['pageviews'],
            'avg_duration_sec' => $r['avg_duration_sec'] === null ? null : (int)$r['avg_duration_sec'],
            'clicks' => (int)$r['clicks'],
        ], $st->fetchAll());
    }

    /**
     * レビューを書いた人が、作品をどこまで使ったか（docs/04_api.mdのbehavior）
     * @param list<int> $reviewIds
     * @return array<int, array{reached_pages: list<string>, duration_sec: int}>
     */
    public function forReviews(array $reviewIds): array
    {
        if ($reviewIds === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($reviewIds), '?'));
        $out = [];
        $st = $this->pdo->prepare("SELECT review_id, SUM(TIMESTAMPDIFF(SECOND, started_at, last_seen_at)) AS sec
            FROM behavior_sessions WHERE review_id IN ({$in}) GROUP BY review_id");
        $st->execute($reviewIds);
        foreach ($st->fetchAll() as $r) {
            $out[(int)$r['review_id']] = ['reached_pages' => [], 'duration_sec' => (int)$r['sec']];
        }
        $st = $this->pdo->prepare("SELECT s.review_id, e.page_path, MIN(e.occurred_at) AS first_at
            FROM behavior_sessions s JOIN behavior_events e ON e.session_id = s.id
            WHERE s.review_id IN ({$in}) AND e.type = 'pageview'
            GROUP BY s.review_id, e.page_path ORDER BY s.review_id, first_at");
        $st->execute($reviewIds);
        foreach ($st->fetchAll() as $r) {
            $out[(int)$r['review_id']]['reached_pages'][] = $r['page_path'];
            $out[(int)$r['review_id']]['duration_sec'] ??= 0;
        }
        return $out;
    }

    /**
     * 作者の集計用：期間内に始まったセッション（docs/10_analytics.mdの2.1）
     * @return list<array{id: int, review_id: ?int, device_type: string, started_at: string, last_seen_at: string}>
     */
    public function sessionsSince(int $projectId, ?string $fromUtc): array
    {
        $st = $this->pdo->prepare('SELECT id, review_id, device_type, started_at, last_seen_at FROM behavior_sessions
            WHERE project_id = ? AND (? IS NULL OR started_at >= ?) ORDER BY started_at');
        $st->execute([$projectId, $fromUtc, $fromUtc]);
        return array_map(static fn ($r) => [
            'id' => (int)$r['id'],
            'review_id' => $r['review_id'] === null ? null : (int)$r['review_id'],
            'device_type' => (string)$r['device_type'],
            'started_at' => (string)$r['started_at'],
            'last_seen_at' => (string)$r['last_seen_at'],
        ], $st->fetchAll());
    }

    /**
     * 作者の集計用：期間内のイベント。セッションごと、時刻の順。多すぎるときは新しいほうから$limit件
     * @return list<array<string, mixed>>
     */
    public function eventsSince(int $projectId, ?string $fromUtc, int $limit): array
    {
        $st = $this->pdo->prepare('SELECT * FROM (
                SELECT id, session_id, type, page_path, selector, x_ratio, y_ratio, scroll_depth, duration_ms, occurred_at
                FROM behavior_events WHERE project_id = ? AND (? IS NULL OR occurred_at >= ?)
                ORDER BY occurred_at DESC, id DESC LIMIT ?
            ) t ORDER BY session_id, occurred_at, id');
        $st->bindValue(1, $projectId, PDO::PARAM_INT);
        $st->bindValue(2, $fromUtc);
        $st->bindValue(3, $fromUtc);
        $st->bindValue(4, $limit, PDO::PARAM_INT);
        $st->execute();
        return $st->fetchAll();
    }
}
