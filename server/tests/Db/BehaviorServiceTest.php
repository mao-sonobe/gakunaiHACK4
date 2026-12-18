<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Repository\BehaviorRepository;
use Fbp\Service\BehaviorService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class BehaviorServiceTest extends ReviewTestCase
{
    private const NOW_MS = 1797390000000; // 2026-12-16 03:00:00 UTC

    private function behavior(array $limits = []): BehaviorService
    {
        return new BehaviorService(new BehaviorRepository($this->pdo), new Config(['limits' => $limits]), new Clock(new DateTimeImmutable($this->now)));
    }

    /** @return array<string, mixed> */
    private function projectRow(): array
    {
        $this->project('a', [$this->user('Author')]);
        return $this->pdo->query("SELECT * FROM projects WHERE slug = 'a'")->fetch();
    }

    /** @param list<array<string, mixed>> $events @return array<string, mixed> */
    private function body(array $events): array
    {
        return ['session_uid' => str_repeat('ab', 16), 'viewport' => [390, 844], 'device_type' => 'mobile', 'events' => $events];
    }

    public function test正しいイベントだけをまとめて保存しクエリは落とす(): void
    {
        $p = $this->projectRow();
        $n = $this->behavior()->record($p, null, $this->body([
            ['t' => 'pageview', 'path' => '/register?email=a@b#x', 'at' => self::NOW_MS],
            ['t' => 'click', 'path' => '/register', 'sel' => 'form > button', 'x' => 0.5, 'y' => 1.7, 'at' => self::NOW_MS + 10],
            ['t' => 'scroll', 'path' => '/register', 'depth' => 75, 'at' => self::NOW_MS + 20],
            ['t' => 'scroll', 'path' => '/register', 'depth' => 33, 'at' => self::NOW_MS + 30],
            ['t' => 'leave', 'path' => '/register', 'dur' => 63000, 'at' => self::NOW_MS + 40],
            ['t' => 'keydown', 'path' => '/register', 'at' => self::NOW_MS],
            ['t' => 'pageview', 'path' => '/old', 'at' => self::NOW_MS - 25 * 3600 * 1000],
            ['t' => 'pageview', 'path' => 'https://evil.example/', 'at' => self::NOW_MS],
        ]));
        self::assertSame(4, $n);
        $rows = $this->pdo->query('SELECT type, page_path, x_ratio, y_ratio, scroll_depth, duration_ms FROM behavior_events ORDER BY id')->fetchAll();
        self::assertSame('/register', $rows[0]['page_path']);
        self::assertSame('1.00000', $rows[1]['y_ratio']);
        self::assertSame(75, (int)$rows[2]['scroll_depth']);
        self::assertSame(63000, (int)$rows[3]['duration_ms']);
        $s = $this->pdo->query('SELECT device_type, page_count, event_count FROM behavior_sessions')->fetch();
        self::assertSame(['mobile', 1, 4], [$s['device_type'], (int)$s['page_count'], (int)$s['event_count']]);
    }

    public function test1セッション500件を超えたら記録しない(): void
    {
        $p = $this->projectRow();
        $e = array_fill(0, 3, ['t' => 'pageview', 'path' => '/', 'at' => self::NOW_MS]);
        self::assertSame(3, $this->behavior(['events_per_session' => 5])->record($p, null, $this->body($e)));
        self::assertSame(2, $this->behavior(['events_per_session' => 5])->record($p, null, $this->body($e)));
        self::assertSame(0, $this->behavior(['events_per_session' => 5])->record($p, null, $this->body($e)));
    }

    public function test作者が記録を切っていたら保存しない(): void
    {
        $p = $this->projectRow();
        $p['tracking_enabled'] = 0;
        self::assertSame(0, $this->behavior()->record($p, null, $this->body([['t' => 'pageview', 'path' => '/', 'at' => self::NOW_MS]])));
    }

    public function testレビュー中の操作はレビューと結びつき作者に到達画面として出る(): void
    {
        $author = $this->user('Author');
        $slug = $this->project('a', [$author]);
        $p = $this->pdo->query("SELECT * FROM projects WHERE slug = 'a'")->fetch();
        $reviewer = $this->user('R');
        $draft = $this->service()->startDraft($slug, $reviewer);
        $this->behavior()->record($p, (int)$draft['id'], $this->body([
            ['t' => 'pageview', 'path' => '/', 'at' => self::NOW_MS],
            ['t' => 'pageview', 'path' => '/register', 'at' => self::NOW_MS + 1000],
            ['t' => 'pageview', 'path' => '/', 'at' => self::NOW_MS + 2000],
        ]));
        $svc = $this->service();
        $svc->update((int)$draft['id'], $reviewer, ['one_fix' => '登録ボタンを押したあと何も出ず、登録できたか分からない', 'good_point' => '見た目']);
        $this->pin((int)$draft['id']);
        $svc->submit((int)$draft['id'], $reviewer);
        $this->review($this->project('b', [$this->user('B')]), $author);
        $item = $this->service()->listForProject($slug, $author)['data'][0];
        self::assertSame(['/', '/register'], $item['behavior']['reached_pages']);
    }
}
