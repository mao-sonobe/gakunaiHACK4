<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 外部のサービスのアカウントと、このサービスのアカウントのつながり */
final class IdentityRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function userId(string $provider, string $subject): ?int
    {
        $st = $this->pdo->prepare('SELECT user_id FROM user_identities WHERE provider = ? AND subject = ?');
        $st->execute([$provider, $subject]);
        $id = $st->fetchColumn();
        return $id === false ? null : (int)$id;
    }

    /** 同じサービスの別のアカウントをすでにつないでいるときなど、重なったらfalse */
    public function link(int $userId, string $provider, string $subject, string $email): bool
    {
        try {
            $this->pdo->prepare('INSERT INTO user_identities (user_id, provider, subject, email) VALUES (?, ?, ?, ?)')->execute([$userId, $provider, $subject, $email]);
            return true;
        } catch (\PDOException $e) {
            if (($e->errorInfo[1] ?? null) === 1062) {
                return false;
            }
            throw $e;
        }
    }

    /** アカウントにつないだGoogleやGitHubを、すべて外す */
    public function unlinkAll(int $userId): void
    {
        $this->pdo->prepare('DELETE FROM user_identities WHERE user_id = ?')->execute([$userId]);
    }

    /** @return list<array{provider: string, email: string}> */
    public function listFor(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT provider, email FROM user_identities WHERE user_id = ? ORDER BY id');
        $st->execute([$userId]);
        return $st->fetchAll();
    }

    /** @template T @param callable(): T $fn @return T */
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
