<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** ウィジェットの受け口で使う（docs/06_widget.md、docs/04_api.mdの /widget/*） */
final class WidgetRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @return array<string, mixed>|null */
    public function projectByKey(string $key): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM projects WHERE widget_key = ? AND deleted_at IS NULL');
        $st->execute([$key]);
        return $st->fetch() ?: null;
    }

    public function originAllowed(int $projectId, string $origin): bool
    {
        $st = $this->pdo->prepare('SELECT 1 FROM project_origins WHERE project_id = ? AND origin = ?');
        $st->execute([$projectId, $origin]);
        return (bool)$st->fetchColumn();
    }

    /** プリフライト（OPTIONS）にはキーが来ないので、どれかの作品に登録されたオリジンかだけを見る */
    public function originRegistered(string $origin): bool
    {
        $st = $this->pdo->prepare('SELECT 1 FROM project_origins WHERE origin = ? LIMIT 1');
        $st->execute([$origin]);
        return (bool)$st->fetchColumn();
    }

    /** @param list<string> $origins */
    public function replaceOrigins(int $projectId, array $origins): void
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare('DELETE FROM project_origins WHERE project_id = ?')->execute([$projectId]);
            $st = $this->pdo->prepare('INSERT INTO project_origins (project_id, origin) VALUES (?, ?)');
            foreach ($origins as $o) {
                $st->execute([$projectId, $o]);
            }
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public function setKey(int $projectId, string $key): void
    {
        $this->pdo->prepare('UPDATE projects SET widget_key = ? WHERE id = ?')->execute([$key, $projectId]);
    }

    public function setTracking(int $projectId, bool $on): void
    {
        $this->pdo->prepare('UPDATE projects SET tracking_enabled = ? WHERE id = ?')->execute([$on ? 1 : 0, $projectId]);
    }

    /** 最後にウィジェットから受け取った時刻（行動ログの最終受信） */
    public function lastReceivedAt(int $projectId): ?string
    {
        $st = $this->pdo->prepare('SELECT MAX(last_seen_at) FROM behavior_sessions WHERE project_id = ?');
        $st->execute([$projectId]);
        $v = $st->fetchColumn();
        return $v === false || $v === null ? null : (string)$v;
    }

    public function markConnected(int $projectId, string $at): void
    {
        $this->pdo->prepare('UPDATE projects SET widget_connected_at = ? WHERE id = ? AND widget_connected_at IS NULL')->execute([$at, $projectId]);
    }

    public function createSession(int $reviewId, int $projectId, int $reviewerId, string $tokenHash, string $expiresAt): void
    {
        $this->pdo->prepare('INSERT INTO review_sessions (review_id, project_id, reviewer_id, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$reviewId, $projectId, $reviewerId, $tokenHash, $expiresAt]);
    }

    /** @return array<string, mixed>|null */
    public function sessionByHash(string $hash): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM review_sessions WHERE token_hash = ?');
        $st->execute([$hash]);
        return $st->fetch() ?: null;
    }

    public function activateSession(int $id, string $at, string $expiresAt): void
    {
        $this->pdo->prepare('UPDATE review_sessions SET activated_at = ?, expires_at = ? WHERE id = ? AND activated_at IS NULL')
            ->execute([$at, $expiresAt, $id]);
    }

    public function pinCount(int $reviewId): int
    {
        $st = $this->pdo->prepare('SELECT COUNT(*) FROM review_pins WHERE review_id = ?');
        $st->execute([$reviewId]);
        return (int)$st->fetchColumn();
    }

    public function lastSortOrder(int $reviewId): int
    {
        $st = $this->pdo->prepare('SELECT COALESCE(MAX(sort_order), 0) FROM review_pins WHERE review_id = ?');
        $st->execute([$reviewId]);
        return (int)$st->fetchColumn();
    }

    /** @param array<string, mixed> $p */
    public function createPin(array $p): int
    {
        $this->pdo->prepare('INSERT INTO review_pins (review_id, page_url, page_path, selector, el_x_ratio, el_y_ratio, page_x, page_y,
            viewport_w, viewport_h, scroll_x, scroll_y, comment, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$p['review_id'], $p['page_url'], $p['page_path'], $p['selector'], $p['el_x_ratio'], $p['el_y_ratio'],
                $p['page_x'], $p['page_y'], $p['viewport_w'], $p['viewport_h'], $p['scroll_x'], $p['scroll_y'], $p['comment'], $p['sort_order']]);
        return (int)$this->pdo->lastInsertId();
    }

    /** 付箋と、そのレビューの作品・書いた人・状態 @return array<string, mixed>|null */
    public function findPin(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT p.*, r.project_id, r.reviewer_id, r.status AS review_status
            FROM review_pins p JOIN reviews r ON r.id = p.review_id WHERE p.id = ?');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    public function deletePin(int $id): void
    {
        $this->pdo->prepare('DELETE FROM pin_insights WHERE pin_id = ?')->execute([$id]);
        $this->pdo->prepare('DELETE FROM review_pins WHERE id = ?')->execute([$id]);
    }

    public function updatePinComment(int $id, string $comment): void
    {
        $this->pdo->prepare('UPDATE review_pins SET comment = ? WHERE id = ?')->execute([$comment, $id]);
    }

    /** @param list<int> $ids 並べたい順 */
    public function reorderPins(int $reviewId, array $ids): void
    {
        $st = $this->pdo->prepare('UPDATE review_pins SET sort_order = ? WHERE id = ? AND review_id = ?');
        foreach ($ids as $i => $id) {
            $st->execute([$i + 1, $id, $reviewId]);
        }
    }

    public function setScreenshot(int $id, string $path): void
    {
        $this->pdo->prepare('UPDATE review_pins SET screenshot_path = ? WHERE id = ?')->execute([$path, $id]);
    }
}
