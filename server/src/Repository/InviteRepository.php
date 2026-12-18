<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** チームへの招待とメンバー（docs/03_database.mdの3.4） */
final class InviteRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * 招待を作る。同じメールアドレスへの招待中のものは消してから作る（前のURLは使えなくなる）。
     * メンバーと、まだ受けていない期限内の招待を合わせて$maxSeatsに達していたら、作らずにnullを返す。
     * 作品の行を押さえてから数えるので、同時に招待しても上限を超えない（docs/08_business_rules.mdの3.1）
     */
    public function createWithinLimit(int $projectId, string $email, string $tokenHash, int $invitedBy, string $expiresAt, string $now, int $maxSeats): ?int
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare('SELECT id FROM projects WHERE id = ? FOR UPDATE')->execute([$projectId]);
            $this->pdo->prepare('DELETE FROM project_invites WHERE project_id = ? AND email = ? AND accepted_at IS NULL')
                ->execute([$projectId, $email]);
            $st = $this->pdo->prepare('SELECT (SELECT COUNT(*) FROM project_members WHERE project_id = ?)
                + (SELECT COUNT(*) FROM project_invites WHERE project_id = ? AND accepted_at IS NULL AND expires_at > ?)');
            $st->execute([$projectId, $projectId, $now]);
            if ((int)$st->fetchColumn() >= $maxSeats) {
                $this->pdo->rollBack();
                return null;
            }
            $this->pdo->prepare('INSERT INTO project_invites (project_id, email, token_hash, invited_by, expires_at) VALUES (?, ?, ?, ?, ?)')
                ->execute([$projectId, $email, $tokenHash, $invitedBy, $expiresAt]);
            $id = (int)$this->pdo->lastInsertId();
            $this->pdo->commit();
            return $id;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /** まだ受けていない期限内の招待。古い順 @return list<array<string, mixed>> */
    public function pending(int $projectId, string $now): array
    {
        $st = $this->pdo->prepare('SELECT i.id, i.email, i.expires_at, i.invited_by, u.display_name AS invited_by_name
            FROM project_invites i LEFT JOIN users u ON u.id = i.invited_by
            WHERE i.project_id = ? AND i.accepted_at IS NULL AND i.expires_at > ? ORDER BY i.id');
        $st->execute([$projectId, $now]);
        return $st->fetchAll();
    }

    /** まだ受けていない招待を消す。この作品の招待でなければfalse */
    public function deletePending(int $projectId, int $inviteId): bool
    {
        $st = $this->pdo->prepare('DELETE FROM project_invites WHERE id = ? AND project_id = ? AND accepted_at IS NULL');
        $st->execute([$inviteId, $projectId]);
        return $st->rowCount() === 1;
    }

    /** 状態にかかわらず、トークンの招待と作品、招待した人の表示名。作品が削除されていればnull @return array<string, mixed>|null */
    public function findWithProject(string $tokenHash): ?array
    {
        $st = $this->pdo->prepare('SELECT i.id, i.email, i.expires_at, i.accepted_at, p.slug, p.title, u.display_name AS invited_by_name
            FROM project_invites i JOIN projects p ON p.id = i.project_id LEFT JOIN users u ON u.id = i.invited_by
            WHERE i.token_hash = ? AND p.deleted_at IS NULL');
        $st->execute([$tokenHash]);
        return $st->fetch() ?: null;
    }

    /** 使われておらず期限内で、作品が削除されていない招待 @return array<string, mixed>|null */
    public function findUsable(string $tokenHash, string $now): ?array
    {
        $st = $this->pdo->prepare('SELECT i.* FROM project_invites i JOIN projects p ON p.id = i.project_id
            WHERE i.token_hash = ? AND i.accepted_at IS NULL AND i.expires_at > ? AND p.deleted_at IS NULL');
        $st->execute([$tokenHash, $now]);
        return $st->fetch() ?: null;
    }

    /** 招待を使用済みにしてメンバーに入れる。すでにメンバーなら役割は変えない。先に使われていたらfalse */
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

    /** メンバーを外す。最後のownerなら外さずにfalse。ownerの行を押さえてから数えるので、同時に外し合っても0人にならない */
    public function removeMember(int $projectId, int $userId): bool
    {
        $this->pdo->beginTransaction();
        try {
            $st = $this->pdo->prepare("SELECT user_id FROM project_members WHERE project_id = ? AND role = 'owner' FOR UPDATE");
            $st->execute([$projectId]);
            $owners = array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
            if ($owners === [$userId]) {
                $this->pdo->rollBack();
                return false;
            }
            $this->pdo->prepare('DELETE FROM project_members WHERE project_id = ? AND user_id = ?')->execute([$projectId, $userId]);
            $this->pdo->commit();
            return true;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }
}
