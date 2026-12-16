<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Repository\AiUsageRepository;
use Fbp\Repository\MigrationRepository;
use Fbp\Repository\SeedRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Support\Config;
use Fbp\Support\Db;
use PDO;
use PHPUnit\Framework\TestCase;

/** テスト用DB（fbp_test）を使う。FBP_TEST_DB=1 のときだけ動く */
final class AiUsageRepositoryTest extends TestCase
{
    private PDO $pdo;

    protected function setUp(): void
    {
        if (getenv('FBP_TEST_DB') !== '1') {
            self::markTestSkipped('FBP_TEST_DB=1 のときだけ動かします（make test）');
        }
        $root = dirname(__DIR__, 2);
        $this->pdo = Db::connect(Config::load($root . '/config/config.php')->require('test_db'));
        (new MigrationRepository($this->pdo))->migrate($root . '/migrations');
        $this->pdo->exec('DELETE FROM ai_suggestions');
        (new SeedRepository($this->pdo))->settings(require $root . '/bin/seed-data/settings.php');
    }

    private function insert(int $projectId, string $status, string $model, ?int $in, ?int $out, string $createdAt): void
    {
        $this->pdo->prepare('INSERT INTO ai_suggestions (project_id, requested_by, status, model, input_tokens, output_tokens, created_at)
            VALUES (?, 1, ?, ?, ?, ?, ?)')->execute([$projectId, $status, $model, $in, $out, $createdAt]);
    }

    public function test失敗と期間外とほかの作品は回数に数えない(): void
    {
        $this->insert(12, 'done', 'm', 10, 1, '2026-12-16 00:00:00');
        $this->insert(12, 'queued', 'm', null, null, '2026-12-16 10:00:00');
        $this->insert(12, 'running', 'm', null, null, '2026-12-16 14:59:59');
        $this->insert(12, 'failed', 'm', 10, 1, '2026-12-16 11:00:00');
        $this->insert(12, 'done', 'm', 10, 1, '2026-12-16 15:00:00');
        $this->insert(13, 'done', 'm', 10, 1, '2026-12-16 11:00:00');

        $repo = new AiUsageRepository($this->pdo);
        self::assertSame(3, $repo->countRequests(12, '2026-12-16 00:00:00', '2026-12-16 15:00:00'));
    }

    public function test失敗も含めてモデルごとにトークンを合計する(): void
    {
        $this->insert(12, 'done', 'a', 100, 10, '2026-12-01 00:00:00');
        $this->insert(13, 'failed', 'a', 50, 5, '2026-12-02 00:00:00');
        $this->insert(12, 'queued', 'a', null, null, '2026-12-03 00:00:00');
        $this->insert(12, 'done', 'b', 7, 3, '2026-12-04 00:00:00');
        $this->insert(12, 'done', 'a', 1000, 1000, '2027-01-01 00:00:00');

        $rows = (new AiUsageRepository($this->pdo))->tokensByModel('2026-12-01 00:00:00', '2027-01-01 00:00:00');
        usort($rows, fn ($x, $y) => strcmp($x['model'], $y['model']));
        self::assertSame([
            ['model' => 'a', 'input_tokens' => 150, 'output_tokens' => 15],
            ['model' => 'b', 'input_tokens' => 7, 'output_tokens' => 3],
        ], $rows);
    }

    public function testsettingsの値をJSONから戻して読む(): void
    {
        $settings = new SettingsRepository($this->pdo);
        self::assertSame(3, $settings->get('ai.daily_limit_per_project'));
        self::assertSame(['admin'], $settings->get('unlock.exempt_roles'));
        self::assertSame('x', $settings->get('no.such.key', 'x'));
    }
}
