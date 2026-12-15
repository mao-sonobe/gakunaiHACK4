<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Repository\MigrationRepository;
use Fbp\Repository\SeedRepository;
use Fbp\Repository\SystemRepository;
use Fbp\Support\Config;
use Fbp\Support\Db;
use PDO;
use PHPUnit\Framework\TestCase;

/** テスト用DB（fbp_test）を使う。FBP_TEST_DB=1 のときだけ動く（CIではDBがないので飛ばす） */
final class MigrateAndSeedTest extends TestCase
{
    private PDO $pdo;

    protected function setUp(): void
    {
        if (getenv('FBP_TEST_DB') !== '1') {
            self::markTestSkipped('FBP_TEST_DB=1 のときだけ動かします（make test）');
        }
        $root = dirname(__DIR__, 2);
        $this->pdo = Db::connect(Config::load($root . '/config/config.php')->require('test_db'));
        // まっさらな状態から流す
        foreach ($this->pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $table) {
            $this->pdo->exec('DROP TABLE `' . $table . '`');
        }
    }

    public function testマイグレーションと初期データは2回流しても同じ結果(): void
    {
        $root = dirname(__DIR__, 2);
        $migrations = new MigrationRepository($this->pdo);
        self::assertSame(['0001_init.sql'], $migrations->migrate($root . '/migrations'));
        self::assertSame([], $migrations->migrate($root . '/migrations'));
        self::assertSame('0001_init', (new SystemRepository($this->pdo))->schemaVersion());

        $seed = new SeedRepository($this->pdo);
        for ($i = 0; $i < 2; $i++) {
            $seed->tags(require $root . '/bin/seed-data/tags.php');
            $seed->settings(require $root . '/bin/seed-data/settings.php');
            $seed->admin('Admin@Example.com', password_hash('x', PASSWORD_DEFAULT), '運営');
        }
        self::assertSame(24, (int)$this->pdo->query('SELECT COUNT(*) FROM tags')->fetchColumn());
        self::assertSame('"all_after_one"', $this->pdo->query("SELECT value FROM settings WHERE `key` = 'unlock.mode'")->fetchColumn());
        self::assertSame('admin', $this->pdo->query("SELECT role FROM users WHERE email = 'admin@example.com'")->fetchColumn());
    }
}
