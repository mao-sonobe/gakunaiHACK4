<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** チームへの招待とメンバー（docs/03_database.md の3.4） */
final class InviteRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function create(int $projectId, string $email, string $tokenHash, int $invitedBy, string $expiresAt): void
    {
        $this->pdo->prepare('INSERT INTO project_invites (project_id, email, token_hash, invited_by, expires_at) VALUES (?, ?, ?, ?, ?)')
            ->execute([$projectId, $email, $tokenHash, $invitedBy, $expiresAt]);
    }

    /** 使われておらず期限内の招待 @return array<string, mixed>|null */
    public function findUsable(string $tokenHash, string $now): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM project_invites WHERE token_hash = ? AND accepted_at IS NULL AND expires_at > ?');
        $st->execute([$tokenHash, $now]);
        return $st->fetch() ?: null;
    }

    /** 招待を使用済みにしてメンバーに入れる。すでにメンバーなら役割は変えない。先に使われていたら false */
    public function accept(int $inviteId, int $projectId, int $userId, string $now): bool
    {
        $this->pdo->beginTransaction();
        try {
            $st = $this->pdo->prepare('UPDATE project_invites SET accepted_at = ? WHERE id = ? AND accepted_at IS NULL');
            $st->execute([$now, $inviteId]);
            if ($st->rowCount() !== 1) {
                $this->pdo->rollBack();
                return false;
            }
            $this->pdo->prepare("INSERT IGNORE INTO project_members (project_id, user_id, role) VALUES (?, ?, 'member')")
                ->execute([$projectId, $userId]);
            $this->pdo->commit();
            return true;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public function isMemberEmail(int $projectId, string $email): bool
    {
        $st = $this->pdo->prepare('SELECT 1 FROM project_members m JOIN users u ON u.id = m.user_id WHERE m.project_id = ? AND u.email = ?');
        $st->execute([$projectId, $email]);
        return (bool)$st->fetchColumn();
    }

    public function ownerCount(int $projectId): int
    {
        $st = $this->pdo->prepare("SELECT COUNT(*) FROM project_members WHERE project_id = ? AND role = 'owner'");
        $st->execute([$projectId]);
        return (int)$st->fetchColumn();
    }

    public function removeMember(int $projectId, int $userId): void
    {
        $this->pdo->prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?')->execute([$projectId, $userId]);
    }
}
