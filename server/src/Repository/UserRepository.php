<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

final class UserRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @return array<string, mixed>|null */
    public function findByEmail(string $email): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL');
        $st->execute([$email]);
        return $st->fetch() ?: null;
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    /** 同じ人の同時の操作を順番にする（トランザクションの中で呼ぶ） */
    public function lock(int $id): void
    {
        $this->pdo->prepare('SELECT id FROM users WHERE id = ? FOR UPDATE')->execute([$id]);
    }

    public function emailExists(string $email): bool
    {
        $st = $this->pdo->prepare('SELECT 1 FROM users WHERE email = ?');
        $st->execute([$email]);
        return (bool)$st->fetchColumn();
    }

    /** 同じメールがすでにあるとき（同時の登録など）はnull */
    public function create(string $email, string $passwordHash, string $displayName, string $affiliation): ?int
    {
        try {
            $this->pdo->prepare('INSERT INTO users (email, password_hash, display_name, affiliation) VALUES (?, ?, ?, ?)')
                ->execute([$email, $passwordHash, $displayName, $affiliation]);
        } catch (\PDOException $e) {
            // 1062 = 重複キー（uq_users_email）
            if (($e->errorInfo[1] ?? null) === 1062) {
                return null;
            }
            throw $e;
        }
        return (int)$this->pdo->lastInsertId();
    }

    public function markEmailVerified(int $id, string $at): void
    {
        $this->pdo->prepare('UPDATE users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?')->execute([$at, $id]);
    }

    /** 承認待ちの人を学内にする。ほかの所属は変えない */
    public function approveAsCampus(int $id): void
    {
        $this->pdo->prepare("UPDATE users SET affiliation = 'campus' WHERE id = ? AND affiliation = 'pending'")->execute([$id]);
    }

    /** 前からあるパスワード、セッション、MCPのトークンをすべて使えなくする */
    public function resetAccess(int $id, string $passwordHash, string $at): void
    {
        $this->pdo->prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1 WHERE id = ?')->execute([$passwordHash, $id]);
        $this->pdo->prepare('UPDATE mcp_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')->execute([$at, $id]);
        $this->pdo->prepare('UPDATE mcp_grants SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')->execute([$at, $id]);
    }

    public function updateProfile(int $id, string $displayName, ?int $grade, ?string $bio): void
    {
        $this->pdo->prepare('UPDATE users SET display_name = ?, grade = ?, bio = ? WHERE id = ?')->execute([$displayName, $grade, $bio, $id]);
    }

    public function recordLogin(int $id, string $at, ?string $newHash): void
    {
        if ($newHash !== null) {
            $this->pdo->prepare('UPDATE users SET last_login_at = ?, password_hash = ? WHERE id = ?')->execute([$at, $newHash, $id]);
            return;
        }
        $this->pdo->prepare('UPDATE users SET last_login_at = ? WHERE id = ?')->execute([$at, $id]);
    }
}
