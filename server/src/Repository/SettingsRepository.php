<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** settings テーブルの値（JSON）を読む（docs/03_database.md の3.19） */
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
}
