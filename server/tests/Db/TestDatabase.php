<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Support\Config;
use Fbp\Support\Db;
use PDO;

/** テスト用DB（fbp_test）につないで空にする */
final class TestDatabase
{
    public static function connectEmpty(Config $config): PDO
    {
        $pdo = Db::connect($config->require('test_db'));
        $name = (string)$pdo->query('SELECT DATABASE()')->fetchColumn();
        self::assertTestName($name);
        foreach ($pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $table) {
            $pdo->exec('DROP TABLE `' . $table . '`');
        }
        return $pdo;
    }

    /** config.phpのtest_dbが本番のDBを向いていたら、消す前に止める */
    public static function assertTestName(string $name): void
    {
        if (!str_ends_with($name, '_test')) {
            throw new \RuntimeException("test_dbのDB名（{$name}）が_testで終わっていません。本番のデータを消さないよう止めました");
        }
    }
}
