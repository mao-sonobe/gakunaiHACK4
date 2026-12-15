<?php

declare(strict_types=1);

namespace Fbp\Support;

use PDO;

/** PDO の作成だけを受け持つ。SQL は Repository の中にだけ書く（CLAUDE.md） */
final class Db
{
    /** @param array{dsn: string, user?: string, password?: string} $cfg */
    public static function connect(array $cfg): PDO
    {
        $pdo = new PDO($cfg['dsn'], $cfg['user'] ?? null, $cfg['password'] ?? null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        if ($pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') {
            $pdo->exec("SET NAMES utf8mb4, time_zone = '+00:00'");
        }
        return $pdo;
    }
}
