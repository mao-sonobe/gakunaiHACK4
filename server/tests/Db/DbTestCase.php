<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Repository\MigrationRepository;
use Fbp\Support\Config;
use Fbp\Support\Db;
use PDO;
use PHPUnit\Framework\TestCase;

/** テスト用DB（fbp_test）を空にしてマイグレーションを流す。FBP_TEST_DB=1 のときだけ動く */
abstract class DbTestCase extends TestCase
{
    protected PDO $pdo;
    protected Config $config;

    protected function setUp(): void
    {
        if (getenv('FBP_TEST_DB') !== '1') {
            self::markTestSkipped('FBP_TEST_DB=1 のときだけ動かします（make test）');
        }
        $this->config = Config::load(self::root() . '/config/config.php');
        $this->pdo = Db::connect($this->config->require('test_db'));
        foreach ($this->pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $table) {
            $this->pdo->exec('DROP TABLE `' . $table . '`');
        }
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
