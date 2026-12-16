<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** settingsテーブルの値（JSON）を読む（docs/03_database.mdの3.19） */
final class SettingsRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function get(string $key, mixed $default = null): mixed
    {
        $st = $this->pdo->prepare('SELECT value FROM settings WHERE `key` = ?');
        $st->execute([$key]);
        $v = $st->fetchColumn();
        if ($v === false) {
            return $default;
        }
        return json_decode((string)$v, true);
    }

    /** 値を入れる（なければ足す）。値はJSONにして保存する */
    public function set(string $key, mixed $value): void
    {
        $this->pdo->prepare('INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)')
            ->execute([$key, json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)]);
    }
}
