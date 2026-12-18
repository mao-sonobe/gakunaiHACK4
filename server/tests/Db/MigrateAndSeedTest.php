<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Repository\MigrationRepository;
use Fbp\Repository\SeedRepository;
use Fbp\Repository\SystemRepository;

/** マイグレーションと初期データ */
final class MigrateAndSeedTest extends DbTestCase
{
    protected function migrateOnSetUp(): bool
    {
        return false;
    }

    public function testマイグレーションと初期データは2回流しても同じ結果(): void
    {
        $root = self::root();
        $migrations = new MigrationRepository($this->pdo);
        self::assertSame([
            '0001_init.sql',
            '0002_review_pin_scroll.sql',
            '0003_mcp_tokens.sql',
            '0004_repo_snapshots_is_public_null.sql',
            '0005_notifications_email_failed_at.sql',
            '0006_external_login.sql',
            '0007_mcp_oauth.sql',
            '0008_recommendations.sql',
            '0009_password_resets.sql',
            '0010_review_pin_fixed.sql',
            '0011_project_thumbnail.sql',
            '0012_campus_verification.sql',
            '0013_account_settings.sql',
            '0014_pin_insights.sql',
            '0015_update_log_drafts.sql',
            '0016_improvement_chats.sql',
            '0017_improvement_chats_per_pin.sql',
            '0018_unlock_one_for_one.sql',
            '0019_unlock_no_exempt.sql',
        ], $migrations->migrate($root . '/migrations'));
        self::assertSame([], $migrations->migrate($root . '/migrations'));
        self::assertSame('0019_unlock_no_exempt', (new SystemRepository($this->pdo))->schemaVersion());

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
        self::assertSame('"one_for_one"', $this->pdo->query("SELECT value FROM settings WHERE `key` = 'unlock.mode'")->fetchColumn());
        self::assertSame('admin', $this->pdo->query("SELECT role FROM users WHERE email = 'admin@example.com'")->fetchColumn());
    }
}
