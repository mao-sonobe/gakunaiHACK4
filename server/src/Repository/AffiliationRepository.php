<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 学内の確認（campus_verifications）とOB・OGの申請（alumni_applications）。docs/03_database.mdの3.22 */
final class AffiliationRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function createVerification(int $userId, string $email, string $tokenHash, string $expiresAt): void
    {
        $this->pdo->prepare('INSERT INTO campus_verifications (user_id, email, token_hash, expires_at) VALUES (?, ?, ?, ?)')
            ->execute([$userId, $email, $tokenHash, $expiresAt]);
    }

    /**
     * まだ使っていない、期限内のトークン。同時に2回使われないよう行を押さえる（トランザクションの中で呼ぶ）
     * @return array<string, mixed>|null
     */
    public function lockUsableVerification(string $tokenHash, string $now): ?array
    {
        $st = $this->pdo->prepare('SELECT id, user_id, email FROM campus_verifications
            WHERE token_hash = ? AND verified_at IS NULL AND expires_at > ? FOR UPDATE');
        $st->execute([$tokenHash, $now]);
        return $st->fetch() ?: null;
    }

    /** その人のまだ使っていないトークンを、すべて使用済みにする */
    public function closeVerificationsFor(int $userId, string $now): void
    {
        $this->pdo->prepare('UPDATE campus_verifications SET verified_at = ? WHERE user_id = ? AND verified_at IS NULL')
            ->execute([$now, $userId]);
    }

    public function setAffiliation(int $userId, string $affiliation): void
    {
        $this->pdo->prepare('UPDATE users SET affiliation = ? WHERE id = ?')->execute([$affiliation, $userId]);
    }

    public function createApplication(int $userId, string $name, int $year): int
    {
        $this->pdo->prepare('INSERT INTO alumni_applications (user_id, name, graduation_year) VALUES (?, ?, ?)')
            ->execute([$userId, $name, $year]);
        return (int)$this->pdo->lastInsertId();
    }

    /** その人のいちばん新しい申請 @return array<string, mixed>|null */
    public function latestApplicationOf(int $userId): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM alumni_applications WHERE user_id = ? ORDER BY id DESC LIMIT 1');
        $st->execute([$userId]);
        return $st->fetch() ?: null;
    }

    /** 審査する申請を押さえる（トランザクションの中で呼ぶ） @return array<string, mixed>|null */
    public function lockApplication(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM alumni_applications WHERE id = ? FOR UPDATE');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    public function decideApplication(int $id, string $status, ?string $reason, int $adminId, string $now): void
    {
        $this->pdo->prepare('UPDATE alumni_applications SET status = ?, reject_reason = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?')
            ->execute([$status, $reason, $adminId, $now, $id]);
    }

    /** 運営の一覧。申請した人の表示名とメールアドレスも付ける @return list<array<string, mixed>> */
    public function applications(?string $status, int $limit, int $offset): array
    {
        [$where, $args] = self::statusWhere($status);
        $st = $this->pdo->prepare("SELECT a.*, u.display_name, u.email FROM alumni_applications a JOIN users u ON u.id = a.user_id
            {$where} ORDER BY a.created_at DESC, a.id DESC LIMIT " . max(1, $limit) . ' OFFSET ' . max(0, $offset));
        $st->execute($args);
        return $st->fetchAll();
    }

    public function applicationCount(?string $status): int
    {
        [$where, $args] = self::statusWhere($status);
        $st = $this->pdo->prepare("SELECT COUNT(*) FROM alumni_applications a JOIN users u ON u.id = a.user_id {$where}");
        $st->execute($args);
        return (int)$st->fetchColumn();
    }

    /** 自分の作品（チームの作品を含む）に届いたレビューの合計 */
    public function receivedReviewCount(int $userId): int
    {
        $st = $this->pdo->prepare('SELECT COALESCE(SUM(p.review_count), 0) FROM project_members m
            JOIN projects p ON p.id = m.project_id AND p.deleted_at IS NULL WHERE m.user_id = ?');
        $st->execute([$userId]);
        return (int)$st->fetchColumn();
    }

    /** @return list<int> */
    public function adminIds(): array
    {
        return array_map('intval', $this->pdo->query("SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL ORDER BY id")->fetchAll(PDO::FETCH_COLUMN));
    }

    /** @param array<string, mixed> $meta */
    public function audit(int $actorId, string $action, int $targetId, array $meta): void
    {
        $this->pdo->prepare("INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) VALUES (?, ?, 'user', ?, ?)")
            ->execute([$actorId, $action, $targetId, json_encode($meta, JSON_UNESCAPED_UNICODE)]);
    }

    public function transaction(callable $fn): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $out = $fn();
            $this->pdo->commit();
            return $out;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /** @return array{0: string, 1: list<string>} */
    private static function statusWhere(?string $status): array
    {
        return $status === null ? ['WHERE u.deleted_at IS NULL', []] : ['WHERE u.deleted_at IS NULL AND a.status = ?', [$status]];
    }
}
