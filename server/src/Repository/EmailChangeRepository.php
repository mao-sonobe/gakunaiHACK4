<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** メールアドレスの変更の確認のトークン（email_changes）。トークンそのものは持たず、SHA-256だけを扱う */
final class EmailChangeRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function create(int $userId, string $newEmail, string $tokenHash, string $expiresAt): void
    {
        $this->pdo->prepare('INSERT INTO email_changes (user_id, new_email, token_hash, expires_at) VALUES (?, ?, ?, ?)')
            ->execute([$userId, $newEmail, $tokenHash, $expiresAt]);
    }

    /**
     * まだ使っていない、期限内のトークン。同時に2回使われないよう行を押さえる（トランザクションの中で呼ぶ）
     * @return array<string, mixed>|null
     */
    public function lockUsable(string $tokenHash, string $now): ?array
    {
        $st = $this->pdo->prepare('SELECT id, user_id, new_email FROM email_changes
            WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? FOR UPDATE');
        $st->execute([$tokenHash, $now]);
        return $st->fetch() ?: null;
    }

    /** その人の使っていないトークンを、すべて使用済みにする（新しく頼んだら、前に送ったリンクを使えなくする） */
    public function useAllFor(int $userId, string $now): void
    {
        $this->pdo->prepare('UPDATE email_changes SET used_at = ? WHERE user_id = ? AND used_at IS NULL')
            ->execute([$now, $userId]);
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
}
