<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Mail\Mailer;
use Fbp\Repository\NotificationRepository;
use Fbp\Repository\ReminderRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\NotificationService;
use Fbp\Service\Reminder\ReminderJob;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class ReminderJobTest extends ReviewTestCase
{
    private function remind(string $now): int
    {
        $clock = new Clock(new DateTimeImmutable($now));
        $mailer = new class implements Mailer {
            public function send(string $to, string $subject, string $body): void
            {
            }
        };
        $notifications = new NotificationService(new NotificationRepository($this->pdo), $mailer, new Config([]), $clock);
        return (new ReminderJob(new ReminderRepository($this->pdo), $notifications, new SettingsRepository($this->pdo), $clock))->run();
    }

    private function setProject(string $slug, string $column, ?string $value): void
    {
        $this->pdo->prepare("UPDATE projects SET {$column} = ? WHERE slug = ?")->execute([$value, $slug]);
    }

    /** @return list<array{user_id: int, payload: array<string, mixed>}> */
    private function reminders(): array
    {
        $rows = $this->pdo->query("SELECT user_id, payload FROM notifications WHERE type = 'project.reminder' ORDER BY id")->fetchAll();
        return array_map(static fn ($r) => ['user_id' => (int)$r['user_id'], 'payload' => json_decode($r['payload'], true)], $rows);
    }

    public function test14日なにもない作品のメンバー全員に届き30日たつまでは送らない(): void
    {
        $a1 = $this->user('A1');
        $a2 = $this->user('A2');
        $this->project('quiet', [$a1, $a2]);
        $this->project('active', [$a1]);
        $this->setProject('quiet', 'created_at', '2026-11-01 00:00:00');
        $this->setProject('active', 'created_at', '2026-11-01 00:00:00');
        $this->setProject('active', 'last_commit_at', '2026-12-10 00:00:00');

        self::assertSame(1, $this->remind('2026-11-20 00:00:00'));
        $got = $this->reminders();
        self::assertSame([(int)$a1['id'], (int)$a2['id']], array_map(static fn ($r) => $r['user_id'], $got));
        $pid = (string)$this->pdo->query("SELECT id FROM projects WHERE slug = 'quiet'")->fetchColumn();
        self::assertSame(['project_id' => $pid, 'project_slug' => 'quiet', 'project_title' => 'QUIET', 'days' => 19], $got[0]['payload']);

        // 次の日も、29日後も送らない。30日後（49日目）にもう一度
        $this->pdo->exec("UPDATE notifications SET created_at = '2026-11-20 00:00:00'");
        self::assertSame(0, $this->remind('2026-11-21 00:00:00'));
        self::assertSame(0, $this->remind('2026-12-19 23:00:00'));
        self::assertSame(1, $this->remind('2026-12-20 00:00:00'));
        self::assertCount(4, $this->reminders());
    }

    public function test更新ログやコミットがあれば数え直し休止中には送らない(): void
    {
        $a = $this->user('A');
        $this->project('logged', [$a]);
        $this->project('dormant', [$a]);
        $this->setProject('logged', 'created_at', '2026-09-01 00:00:00');
        $this->setProject('logged', 'last_update_log_at', '2026-12-10 00:00:00');
        $this->setProject('dormant', 'created_at', '2026-09-01 00:00:00');
        $this->setProject('dormant', 'last_commit_at', '2026-09-10 00:00:00');

        self::assertSame(0, $this->remind('2026-12-16 00:00:00'));
    }

    public function test削除した作品と運営の作品には送らない(): void
    {
        $a = $this->user('A');
        $admin = $this->user('Admin', 'admin');
        $this->project('deleted', [$a]);
        $this->project('demo', [$admin]);
        foreach (['deleted', 'demo'] as $slug) {
            $this->setProject($slug, 'created_at', '2026-11-01 00:00:00');
        }
        $this->setProject('deleted', 'deleted_at', '2026-11-05 00:00:00');

        self::assertSame(0, $this->remind('2026-11-20 00:00:00'));
    }

    public function testハッカソン作品はイベントの開催日から数える(): void
    {
        $a = $this->user('A');
        $this->project('hack', [$a]);
        $this->setProject('hack', 'created_at', '2026-11-01 00:00:00');
        $this->pdo->exec("INSERT INTO events (name, held_at, status) VALUES ('第4回', '2026-11-15 00:00:00', 'done')");
        $this->pdo->exec("INSERT INTO event_entries (event_id, project_id) SELECT LAST_INSERT_ID(), id FROM projects WHERE slug = 'hack'");

        // 登録日からは19日だが、開催日からは5日なので送らない
        self::assertSame(0, $this->remind('2026-11-20 00:00:00'));
        self::assertSame(1, $this->remind('2026-11-29 00:00:00'));
    }
}
