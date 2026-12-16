<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 通知（docs/03_database.mdの3.17、docs/08_business_rules.mdの4章） */
final class NotificationRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @param array<string, mixed> $payload */
    public function create(int $userId, string $type, array $payload): void
    {
        $this->pdo->prepare('INSERT INTO notifications (user_id, type, payload) VALUES (?, ?, ?)')
            ->execute([$userId, $type, json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
    }

    /** 新しい順。$beforeId より古いものだけ（カーソル） @return list<array<string, mixed>> */
    public function listFor(int $userId, int $limit, ?int $beforeId): array
    {
        $sql = 'SELECT * FROM notifications WHERE user_id = ?' . ($beforeId === null ? '' : ' AND id < ?') . ' ORDER BY id DESC LIMIT ' . max(1, min(50, $limit));
        $st = $this->pdo->prepare($sql);
        $st->execute($beforeId === null ? [$userId] : [$userId, $beforeId]);
        return $st->fetchAll();
    }

    /** @return list<string> */
    public function unreadPayloads(int $userId, string $type): array
    {
        $st = $this->pdo->prepare('SELECT payload FROM notifications WHERE user_id = ? AND type = ? AND read_at IS NULL');
        $st->execute([$userId, $type]);
        return $st->fetchAll(PDO::FETCH_COLUMN);
    }

    public function unreadCount(int $userId): int
    {
        $st = $this->pdo->prepare('SELECT COUNT(*) FROM notifications WHERE user_id = ? AND read_at IS NULL');
        $st->execute([$userId]);
        return (int)$st->fetchColumn();
    }

    /** @param list<int>|null $ids nullなら全部 */
    public function markRead(int $userId, ?array $ids, string $at): void
    {
        if ($ids === null) {
            $this->pdo->prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')->execute([$at, $userId]);
            return;
        }
        if ($ids === []) {
            return;
        }
        $in = implode(',', array_fill(0, count($ids), '?'));
        $this->pdo->prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND id IN ({$in})")
            ->execute([$at, $userId, ...$ids]);
    }

    /**
     * メールでまだ知らせていない通知（メールを受け取る人の、メールで送る種類だけ）
     * @param list<string> $types
     * @param string $since これより新しい通知だけ
     * @param string $retryBefore 送れなかった通知は、この時刻より前に失敗したものだけもう一度試す
     * @return list<array<string, mixed>>
     */
    public function pendingEmails(array $types, string $since, string $retryBefore): array
    {
        if ($types === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($types), '?'));
        $st = $this->pdo->prepare("SELECT n.*, u.email, u.display_name FROM notifications n JOIN users u ON u.id = n.user_id
            WHERE n.emailed_at IS NULL AND n.read_at IS NULL AND n.type IN ({$in}) AND u.notify_email = 1 AND u.deleted_at IS NULL
              AND n.created_at >= ? AND (n.email_failed_at IS NULL OR n.email_failed_at <= ?)
            ORDER BY n.user_id, n.type, n.id");
        $st->execute([...$types, $since, $retryBefore]);
        return $st->fetchAll();
    }

    public function lastEmailedAt(int $userId, string $type): ?string
    {
        $st = $this->pdo->prepare('SELECT MAX(emailed_at) FROM notifications WHERE user_id = ? AND type = ?');
        $st->execute([$userId, $type]);
        $v = $st->fetchColumn();
        return $v === false || $v === null ? null : (string)$v;
    }

    /** @param list<int> $ids */
    public function markEmailed(array $ids, string $at): void
    {
        if ($ids === []) {
            return;
        }
        $in = implode(',', array_fill(0, count($ids), '?'));
        $this->pdo->prepare("UPDATE notifications SET emailed_at = ? WHERE id IN ({$in})")->execute([$at, ...$ids]);
    }

    /** @param list<int> $ids */
    public function markEmailFailed(array $ids, string $at): void
    {
        $in = implode(',', array_fill(0, count($ids), '?'));
        $this->pdo->prepare("UPDATE notifications SET email_failed_at = ? WHERE id IN ({$in})")->execute([$at, ...$ids]);
    }

    public function setNotifyEmail(int $userId, bool $on): void
    {
        $this->pdo->prepare('UPDATE users SET notify_email = ? WHERE id = ?')->execute([$on ? 1 : 0, $userId]);
    }
}
