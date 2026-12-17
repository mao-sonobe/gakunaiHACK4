<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Repository\MigrationRepository;
use Fbp\Support\Config;
use PDO;
use PHPUnit\Framework\TestCase;

/** テスト用DB（fbp_test）を空にしてマイグレーションを流す。FBP_TEST_DB=1のときだけ動く */
abstract class DbTestCase extends TestCase
{
    protected PDO $pdo;
    protected Config $config;

    protected function setUp(): void
    {
        if (getenv('FBP_TEST_DB') !== '1') {
            self::markTestSkipped('FBP_TEST_DB=1のときだけ動かします（make test）');
        }
        $this->config = Config::load(self::root() . '/config/config.php');
        $this->pdo = TestDatabase::connectEmpty($this->config);
        if ($this->migrateOnSetUp()) {
            (new MigrationRepository($this->pdo))->migrate(self::root() . '/migrations');
        }
    }

    protected function migrateOnSetUp(): bool
    {
        return true;
    }

    protected static function root(): string
    {
        return dirname(__DIR__, 2);
    }
}
