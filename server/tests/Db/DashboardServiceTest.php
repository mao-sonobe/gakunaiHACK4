<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Repository\DashboardRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\Analytics\DashboardService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class DashboardServiceTest extends ReviewTestCase
{
    private function dashboard(string $now, array $limits = []): DashboardService
    {
        return new DashboardService(
            new DashboardRepository($this->pdo),
            new SettingsRepository($this->pdo),
            new Config(['limits' => $limits]),
            new Clock(new DateTimeImmutable($now)),
        );
    }

    private function setProject(string $slug, string $column, ?string $value): void
    {
        $this->pdo->prepare("UPDATE projects SET {$column} = ? WHERE slug = ?")->execute([$value, $slug]);
    }

    private function projectId(string $slug): int
    {
        $st = $this->pdo->prepare('SELECT id FROM projects WHERE slug = ?');
        $st->execute([$slug]);
        return (int)$st->fetchColumn();
    }

    private function updateLog(string $slug, string $at, ?string $reviewId = null): void
    {
        $pid = $this->projectId($slug);
        $this->pdo->prepare("INSERT INTO update_logs (project_id, author_id, title, body, published_at) VALUES (?, (SELECT user_id FROM project_members WHERE project_id = ? LIMIT 1), 't', 'b', ?)")
            ->execute([$pid, $pid, $at]);
        if ($reviewId !== null) {
            $this->pdo->prepare('INSERT INTO update_log_reviews (update_log_id, review_id) VALUES (?, ?)')->execute([(int)$this->pdo->lastInsertId(), (int)$reviewId]);
        }
    }

    public function test運営でなければ見られない(): void
    {
        try {
            $this->dashboard('2026-12-16 03:00:00')->get($this->user('Member'), []);
            self::fail('一般のユーザーは見られない');
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
    }

    public function test数える作品とレビューを受けて更新された作品(): void
    {
        $admin = $this->user('Admin', 'admin');
        $a = $this->user('A');
        $b = $this->user('B');
        $c = $this->user('C');
        $r = $this->user('R');
        $this->project('linked', [$a]);
        $this->project('broad', [$b]);
        $this->project('quiet', [$c]);
        $this->project('demo', [$admin]);
        $this->project('hidden', [$c]);
        $this->setProject('hidden', 'visibility', 'private');
        foreach (['linked', 'broad', 'quiet'] as $slug) {
            $this->setProject($slug, 'created_at', '2026-10-01 00:00:00');
        }
        // linkedとbroadにレビュー（12/16 03:01、03:02）。quietは0件のまま
        $rid = $this->review('linked', $r);
        $this->review('broad', $r);
        $this->updateLog('linked', '2026-12-20 00:00:00', $rid);
        $this->pdo->prepare('INSERT INTO repo_snapshots (project_id, fetched_at, last_commit_at) VALUES (?, ?, ?)')
            ->execute([$this->projectId('broad'), '2026-12-23 00:00:00', '2026-12-22 00:00:00']);

        $out = $this->dashboard('2026-12-25 00:00:00')->get($admin, []);
        self::assertTrue($out['small_sample']);
        $m = $out['metrics'];
        self::assertSame(3, $m['projects']['count']);
        self::assertSame(2, $m['reviews']['count']);
        self::assertSame(1, $m['reviews']['reviewers']);
        self::assertSame(1, $m['updated_after_review']['confirmed']);
        self::assertSame(2, $m['updated_after_review']['broad']);
        self::assertSame(2, $m['updated_after_review']['received_review']);
        self::assertEqualsWithDelta(4.0, $m['days_to_update']['median'], 1e-9); // 12/16 03:01から3日と5日（日の端数は切り捨て）
        self::assertSame(1, $out['platform']['zero_review_projects']['count']);
        // R、A、B、Cの一般ユーザー4人のうち、30日以内に書いたのはR
        self::assertSame(['reviewers' => 1, 'members' => 4, 'period_days' => 30, 'rate' => 0.25], $out['platform']['reviewer_share']);
        self::assertSame(3, $out['survival']['all']['projects']);
        self::assertSame(2, $out['survival']['with_reviews']['projects']);
        self::assertSame(1, $out['survival']['without_reviews']['projects']);
        // 3作品とも10/1の登録のあと30日以上あいてから活動したので、10/1に止まったとみなす（あとの再開は数えない、3.1）
        self::assertSame(3, $out['survival']['all']['stopped']);
        self::assertSame(0, $out['survival']['all']['steps'][0]['day']);
    }

    public function test計算した結果を使い回しrefreshで計算し直す(): void
    {
        $admin = $this->user('Admin', 'admin');
        $first = $this->dashboard('2026-12-16 03:00:00')->get($admin, []);
        self::assertSame(0, $first['metrics']['projects']['count']);
        $this->project('later', [$this->user('A')]);

        $cached = $this->dashboard('2026-12-16 03:59:00')->get($admin, []);
        self::assertSame($first['computed_at'], $cached['computed_at']);
        self::assertSame(0, $cached['metrics']['projects']['count']);

        self::assertSame(1, $this->dashboard('2026-12-16 03:59:00')->get($admin, ['refresh' => '1'])['metrics']['projects']['count']);
        self::assertSame('2026-12-16T03:59:00.000Z', $this->dashboard('2026-12-16 04:30:00', ['dashboard_cache_sec' => 3600])->get($admin, [])['computed_at']);
        self::assertSame('2026-12-16T05:00:00.000Z', $this->dashboard('2026-12-16 05:00:00')->get($admin, [])['computed_at']);
    }
}
