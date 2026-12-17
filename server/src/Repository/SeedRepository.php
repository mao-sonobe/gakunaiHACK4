<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 初期データ（docs/03_database.mdの5章）。何度流しても同じ結果になる */
final class SeedRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @param list<array{0: string, 1: string, 2: string}> $tags [name, slug, category] */
    public function tags(array $tags): void
    {
        $st = $this->pdo->prepare('INSERT INTO tags (name, slug, category) VALUES (?, ?, ?)
            ON DUPLICATE KEY UPDATE name = VALUES(name), category = VALUES(category)');
        foreach ($tags as $t) {
            $st->execute($t);
        }
    }

    /** 既にある設定は上書きしない（運営が変えた値を守る） @param array<string, mixed> $settings */
    public function settings(array $settings): void
    {
        $st = $this->pdo->prepare('INSERT IGNORE INTO settings (`key`, value) VALUES (?, ?)');
        foreach ($settings as $key => $value) {
            $st->execute([$key, json_encode($value, JSON_UNESCAPED_UNICODE)]);
        }
    }

    /** 同じメールのユーザーのrole。いなければnull */
    public function roleOf(string $email): ?string
    {
        $st = $this->pdo->prepare('SELECT role FROM users WHERE email = ?');
        $st->execute([strtolower($email)]);
        $role = $st->fetchColumn();
        return $role === false ? null : (string)$role;
    }

    /** 運営アカウントを作る。同じメールのユーザーがいるときは何も変えない（一般ユーザーを黙って運営にしない） */
    public function admin(string $email, string $passwordHash, string $displayName): void
    {
        $this->pdo->prepare("INSERT INTO users (email, password_hash, display_name, role, affiliation, email_verified_at)
            VALUES (?, ?, ?, 'admin', 'campus', CURRENT_TIMESTAMP(3))
            ON DUPLICATE KEY UPDATE email = email")->execute([strtolower($email), $passwordHash, $displayName]);
    }
}
