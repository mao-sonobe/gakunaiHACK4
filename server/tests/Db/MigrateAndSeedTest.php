<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Repository\MigrationRepository;
use Fbp\Repository\SeedRepository;
use Fbp\Repository\SystemRepository;
use Fbp\Support\Config;
use PDO;
use PHPUnit\Framework\TestCase;

/** テスト用DB（fbp_test）を使う。FBP_TEST_DB=1のときだけ動く（CIではDBがないので飛ばす） */
final class MigrateAndSeedTest extends TestCase
{
    private PDO $pdo;

    protected function setUp(): void
    {
        if (getenv('FBP_TEST_DB') !== '1') {
            self::markTestSkipped('FBP_TEST_DB=1のときだけ動かします（make test）');
        }
        $root = dirname(__DIR__, 2);
        // まっさらな状態から流す
        $this->pdo = TestDatabase::connectEmpty(Config::load($root . '/config/config.php'));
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
        // 同じメールの一般ユーザーは運営にしない
        $this->pdo->exec("INSERT INTO users (email, password_hash, display_name) VALUES ('user@example.com', 'h', '一般')");
        $seed->admin('user@example.com', 'x', '運営');
        self::assertSame('member', $seed->roleOf('User@example.com'));
        self::assertNull($seed->roleOf('nobody@example.com'));

        self::assertSame(24, (int)$this->pdo->query('SELECT COUNT(*) FROM tags')->fetchColumn());
        self::assertSame('"all_after_one"', $this->pdo->query("SELECT value FROM settings WHERE `key` = 'unlock.mode'")->fetchColumn());
        self::assertSame('admin', $this->pdo->query("SELECT role FROM users WHERE email = 'admin@example.com'")->fetchColumn());
    }
}
