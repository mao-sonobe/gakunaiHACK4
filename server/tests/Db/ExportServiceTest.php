<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Repository\ExportRepository;
use Fbp\Service\Analytics\ExportService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class ExportServiceTest extends ReviewTestCase
{
    private function exporter(string $salt = 'test-salt'): ExportService
    {
        return new ExportService(
            new ExportRepository($this->pdo),
            new Config(['export' => ['id_salt' => $salt], 'app' => ['timezone' => 'Asia/Tokyo']]),
            new Clock(new DateTimeImmutable('2026-12-16 16:00:00')),
        );
    }

    private function projectId(string $slug): int
    {
        $st = $this->pdo->prepare('SELECT id FROM projects WHERE slug = ?');
        $st->execute([$slug]);
        return (int)$st->fetchColumn();
    }

    public function test運営でなければ書き出せず知らない表は404(): void
    {
        $admin = $this->user('Admin', 'admin');
        foreach ([[$this->user('Member'), 'projects_activity', 403], [$admin, 'users', 404]] as [$user, $table, $status]) {
            try {
                $this->exporter()->export($user, $table);
                self::fail("{$table}は{$status}になる");
            } catch (HttpException $e) {
                self::assertSame($status, $e->status);
            }
        }
    }

    public function test鍵がなければ書き出さない(): void
    {
        $this->expectException(HttpException::class);
        $this->exporter('')->export($this->user('Admin', 'admin'), 'projects_activity');
    }

    public function testProjectsActivityの列と日付(): void
    {
        $admin = $this->user('Admin', 'admin');
        $a = $this->user('A');
        $b = $this->user('B');
        $r = $this->user('R');
        $this->project('team', [$a, $b]);
        $this->project('demo', [$admin]);
        $this->project('gone', [$a]);
        $this->pdo->exec("UPDATE projects SET deleted_at = '2026-12-01 00:00:00' WHERE slug = 'gone'");
        $pid = $this->projectId('team');
        // 登録は12/1 15:00 UTC＝日本時間の12/2
        $this->pdo->prepare("UPDATE projects SET created_at = '2026-12-01 15:00:00' WHERE id = ?")->execute([$pid]);
        $this->pdo->prepare('INSERT INTO project_tags (project_id, tag_id) VALUES (?, 1), (?, 2)')->execute([$pid, $pid]);
        // 同じコミットが2回の取得で見えても1日。12/5 20:00 UTCは日本時間の12/6
        $this->pdo->prepare('INSERT INTO repo_snapshots (project_id, fetched_at, last_commit_at) VALUES (?, ?, ?), (?, ?, ?)')
            ->execute([$pid, '2026-12-06 00:00:00', '2026-12-05 20:00:00', $pid, '2026-12-07 00:00:00', '2026-12-05 20:00:00']);
        $this->pdo->prepare("INSERT INTO update_logs (project_id, author_id, title, body, published_at) VALUES (?, ?, 't', 'b', '2026-12-10 01:00:00')")
            ->execute([$pid, $a['id']]);
        $this->review('team', $r); // 12/16 03:01 UTC

        $out = $this->exporter()->export($admin, 'projects_activity');
        self::assertSame('projects_activity-20261217.csv', $out['filename']);
        $lines = array_map('str_getcsv', explode("\n", trim($out['csv'])));
        self::assertSame(ExportService::PROJECTS_ACTIVITY_COLUMNS, $lines[0]);
        self::assertCount(2, $lines, '運営の作品と削除した作品は書き出さない');
        $row = array_combine($lines[0], $lines[1]);
        self::assertMatchesRegularExpression('/^[0-9a-f]{16}$/', $row['project_id']);
        self::assertNotSame((string)$pid, $row['project_id']);
        self::assertSame($row['project_id'], $this->exporter()->exportId('project', $pid), '何度書き出しても同じID');
        self::assertSame('2026-12-02', $row['started_on']);
        self::assertSame('hackathon', $row['origin']);
        self::assertSame('2', $row['tag_count']);
        self::assertSame('2', $row['member_count']);
        self::assertSame('2026-12-06;2026-12-10', $row['activity_dates']);
        self::assertSame('2026-12-16', $row['review_dates']);
        self::assertSame('2026-12-10', $row['update_log_dates']);
    }
}
