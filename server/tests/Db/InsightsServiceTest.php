<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Repository\BehaviorRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewInsightsRepository;
use Fbp\Service\BehaviorService;
use Fbp\Service\InsightsService;
use Fbp\Service\ReviewInsightsService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/** 作者が見る行動ログの集計（GET /projects/{slug}/insights） */
final class InsightsServiceTest extends ReviewTestCase
{
    private const NOW_MS = 1797390000000; // 2026-12-16 03:00:00 UTC（日本時間 12:00）

    /** @var array<string, mixed> */
    private array $author;

    protected function setUp(): void
    {
        parent::setUp();
        $this->author = $this->user('Author');
        $this->project('a', [$this->author]);
    }

    private function insights(array $settings = []): InsightsService
    {
        return new InsightsService(new ProjectRepository($this->pdo), new BehaviorRepository($this->pdo),
            new Config(['insights' => $settings]), new Clock(new DateTimeImmutable($this->now)),
            new ReviewInsightsService(new ReviewInsightsRepository($this->pdo), new Config(['insights' => $settings])));
    }

    /** @param list<array<string, mixed>> $events 時刻は NOW_MS からのミリ秒 */
    private function visit(string $uid, string $device, array $events, ?int $reviewId = null): void
    {
        $p = $this->pdo->query("SELECT * FROM projects WHERE slug = 'a'")->fetch();
        $events = array_map(static fn ($e) => ['at' => self::NOW_MS + $e['at']] + $e, $events);
        (new BehaviorService(new BehaviorRepository($this->pdo), new Config([]), new Clock(new DateTimeImmutable($this->now))))
            ->record($p, $reviewId, ['session_uid' => str_pad($uid, 32, '0'), 'viewport' => [390, 844], 'device_type' => $device, 'events' => $events]);
    }

    private function code(callable $fn): int
    {
        try {
            $fn();
        } catch (HttpException $e) {
            return $e->status;
        }
        return 0;
    }

    public function test画面ごとの数と離脱とファネルを数える(): void
    {
        // 1人目：/ → /register で離脱。/register で下まで読む
        $this->visit('a1', 'desktop', [
            ['t' => 'pageview', 'path' => '/', 'at' => 0],
            ['t' => 'leave', 'path' => '/', 'dur' => 20000, 'at' => 20000],
            ['t' => 'pageview', 'path' => '/register', 'at' => 20001],
            ['t' => 'scroll', 'path' => '/register', 'depth' => 50, 'at' => 25000],
            ['t' => 'scroll', 'path' => '/register', 'depth' => 100, 'at' => 26000],
            ['t' => 'leave', 'path' => '/register', 'dur' => 40000, 'at' => 60001],
        ]);
        // 2人目：/ だけ見て離脱。席を離れたままの長い滞在は外す。エラーが出た
        $this->visit('b2', 'mobile', [
            ['t' => 'pageview', 'path' => '/', 'at' => 0],
            ['t' => 'error', 'path' => '/', 'at' => 1000],
            ['t' => 'leave', 'path' => '/', 'dur' => 3600000, 'at' => 2000],
        ]);

        $out = $this->insights()->show('a', $this->author, ['days' => '7']);

        self::assertSame(2, $out['sessions']);
        // 1人目は60秒、2人目は2秒（イベントの時刻で数える。まとめて送られてもサーバーの受け取り時刻では数えない）
        self::assertSame(31, $out['avg_session_sec']);
        self::assertSame(['pc' => 1, 'mobile' => 1, 'tablet' => 0, 'unknown' => 0], $out['devices']);
        self::assertSame(['/', '/register'], array_column($out['pages'], 'path'));
        [$top, $register] = $out['pages'];
        self::assertSame([2, 20, null, 0.5, 1], [$top['sessions'], $top['avg_duration_sec'], $top['avg_scroll_depth'], $top['exit_rate'], $top['errors']]);
        self::assertSame([1, 40, 100, 1.0], [$register['sessions'], $register['avg_duration_sec'], $register['avg_scroll_depth'], $register['exit_rate']]);
        self::assertSame([['path' => '/', 'sessions' => 2], ['path' => '/register', 'sessions' => 1]], $out['funnel']);
        // 日本時間の日ごとに、期間の日を全部並べる
        self::assertCount(8, $out['daily']);
        self::assertSame(['date' => '2026-12-16', 'sessions' => 2], $out['daily'][7]);
        self::assertSame(['days' => '7', 'from' => '2026-12-09', 'to' => '2026-12-16'], $out['period']);
    }

    public function test空振りクリックとヒートマップ(): void
    {
        // 同じボタンを3回押しても画面が変わらない
        $this->visit('c3', 'desktop', [
            ['t' => 'pageview', 'path' => '/register', 'at' => 0],
            ['t' => 'click', 'path' => '/register', 'sel' => 'button.save', 'x' => 0.52, 'y' => 0.9, 'at' => 1000],
            ['t' => 'click', 'path' => '/register', 'sel' => 'button.save', 'x' => 0.52, 'y' => 0.9, 'at' => 1500],
            ['t' => 'click', 'path' => '/register', 'sel' => 'button.save', 'x' => 0.53, 'y' => 0.91, 'at' => 2000],
        ]);
        // 3回押したが、すぐに次の画面へ進んだので空振りではない
        $this->visit('d4', 'desktop', [
            ['t' => 'pageview', 'path' => '/register', 'at' => 0],
            ['t' => 'click', 'path' => '/register', 'sel' => 'a.next', 'x' => 0.1, 'y' => 0.1, 'at' => 1000],
            ['t' => 'click', 'path' => '/register', 'sel' => 'a.next', 'x' => 0.1, 'y' => 0.1, 'at' => 1100],
            ['t' => 'click', 'path' => '/register', 'sel' => 'a.next', 'x' => 0.1, 'y' => 0.1, 'at' => 1200],
            ['t' => 'pageview', 'path' => '/home', 'at' => 3000],
        ]);
        // スマホのクリックはPCのヒートマップに入らない
        $this->visit('e5', 'mobile', [
            ['t' => 'pageview', 'path' => '/register', 'at' => 0],
            ['t' => 'click', 'path' => '/register', 'sel' => 'a.next', 'x' => 0.99, 'y' => 0.99, 'at' => 500],
        ]);

        $out = $this->insights()->show('a', $this->author, ['path' => '/register', 'device' => 'pc']);

        self::assertSame([['path' => '/register', 'selector' => 'button.save', 'sessions' => 1]], $out['dead_clicks']);
        self::assertSame('/register', $out['heatmap']['path']);
        self::assertSame(20, $out['heatmap']['grid']);
        self::assertSame(6, $out['heatmap']['clicks']);
        self::assertSame([[2, 2, 3], [10, 18, 3]], $out['heatmap']['cells']);

        $mobile = $this->insights()->show('a', $this->author, ['path' => '/register', 'device' => 'mobile']);
        self::assertSame([[19, 19, 1]], $mobile['heatmap']['cells']);
    }

    public function testレビュアーのセッションを数え期間の外は数えない(): void
    {
        $reviewer = $this->user('R');
        $draft = $this->service()->startDraft('a', $reviewer);
        $this->visit('f6', 'desktop', [['t' => 'pageview', 'path' => '/', 'at' => 0]], (int)$draft['id']);
        $this->visit('0a7', 'desktop', [['t' => 'pageview', 'path' => '/', 'at' => 0]]);
        // 10日前のセッションは7日の期間に入らない
        $this->pdo->exec("UPDATE behavior_sessions SET started_at = started_at - INTERVAL 10 DAY WHERE session_uid LIKE '0a7%'");
        $this->pdo->exec("UPDATE behavior_events e JOIN behavior_sessions s ON s.id = e.session_id SET e.occurred_at = e.occurred_at - INTERVAL 10 DAY WHERE s.session_uid LIKE '0a7%'");

        $week = $this->insights()->show('a', $this->author, ['days' => '7']);
        self::assertSame([1, 1], [$week['sessions'], $week['reviewer_sessions']]);
        $all = $this->insights()->show('a', $this->author, ['days' => 'all']);
        self::assertSame([2, 1], [$all['sessions'], $all['reviewer_sessions']]);
        self::assertSame('2026-12-06', $all['period']['from']);
        self::assertCount(11, $all['daily']);
    }

    public function test作品のメンバーだけが見られ入力の誤りは断る(): void
    {
        $other = $this->user('Other');
        self::assertSame(404, $this->code(fn () => $this->insights()->show('a', $other, [])));
        self::assertSame(404, $this->code(fn () => $this->insights()->show('nope', $this->author, [])));
        self::assertSame(422, $this->code(fn () => $this->insights()->show('a', $this->author, ['days' => '90'])));
        self::assertSame(422, $this->code(fn () => $this->insights()->show('a', $this->author, ['device' => 'tv'])));
        $empty = $this->insights()->show('a', $this->author, []);
        self::assertSame([0, [], [], null], [$empty['sessions'], $empty['pages'], $empty['funnel'], $empty['heatmap']]);
    }

    public function test読むイベントの上限を超えたら新しいほうだけ数えて知らせる(): void
    {
        $this->visit('0b8', 'desktop', [
            ['t' => 'pageview', 'path' => '/old', 'at' => 0],
            ['t' => 'pageview', 'path' => '/new', 'at' => 1000],
        ]);
        $out = $this->insights(['max_events' => 1])->show('a', $this->author, []);
        self::assertTrue($out['truncated']);
        self::assertSame(['/new'], array_column($out['pages'], 'path'));
    }

    /** レビューを直接入れる。時刻は now からの秒 */
    private function addReview(string $status, string $device, int $createdSec, ?int $submittedSec): int
    {
        $pid = (int)$this->pdo->query("SELECT id FROM projects WHERE slug = 'a'")->fetchColumn();
        $reviewer = $this->user('R' . bin2hex(random_bytes(3)));
        $at = fn (?int $sec) => $sec === null ? null : (new DateTimeImmutable($this->now))->modify("{$sec} seconds")->format('Y-m-d H:i:s.v');
        $this->pdo->prepare('INSERT INTO reviews (project_id, reviewer_id, status, device_type, created_at, submitted_at) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$pid, $reviewer['id'], $status, $device, $at($createdSec), $at($submittedSec)]);
        return (int)$this->pdo->lastInsertId();
    }

    /** 付箋を直接入れる。xとyは見えていた範囲（1000×500）の中の位置 */
    private function addPin(int $reviewId, string $path, int $x, int $y, int $createdSec, bool $fixed = false): void
    {
        $at = (new DateTimeImmutable($this->now))->modify("{$createdSec} seconds")->format('Y-m-d H:i:s.v');
        $this->pdo->prepare("INSERT INTO review_pins (review_id, page_url, page_path, selector, page_x, page_y, scroll_y, viewport_w, viewport_h, comment, fixed_at, created_at)
            VALUES (?, '', ?, '', ?, ?, 100, 1000, 500, 'ひみつの文', ?, ?)")
            ->execute([$reviewId, $path, $x, $y + 100, $fixed ? $at : null, $at]);
    }

    public function testウィジェットがなくても、レビューと付箋から数える(): void
    {
        // 送ったレビュー2件（PCとスマホ）、付箋のない前のレビュー1件、書きかけ1件、期間より前のレビュー1件
        $a = $this->addReview('submitted', 'pc', -3600, -3000);       // 10分で送った
        $b = $this->addReview('submitted', 'mobile', -1800, -1500);   // 5分で送った
        $this->addReview('submitted', 'pc', -600, -600);              // 付箋なし
        $draft = $this->addReview('draft', 'pc', -300, null);
        $old = $this->addReview('submitted', 'pc', -864000, -863000); // 10日前
        $this->addPin($a, '/register', 500, 250, -3570, true);        // 30秒後
        $this->addPin($a, '/register', 100, 50, -3300);               // 5分後
        $this->addPin($a, '/', 900, 450, -3060);                      // 9分後
        $this->addPin($b, '/register', 200, 400, -1000);              // 13分後。スマホ
        $this->addPin($draft, '/', 10, 10, -200);
        $this->addPin($old, '/old', 10, 10, -863500);

        $r = $this->insights()->show('a', $this->author, ['days' => '7'])['reviews'];

        self::assertSame(3, $r['submitted']);
        self::assertSame(1, $r['drafts']);
        self::assertSame(['pc' => 2, 'mobile' => 1, 'tablet' => 0, 'unknown' => 0], $r['devices']);
        self::assertSame(4, $r['pins']);
        self::assertSame(1, $r['fixed_pins']);
        // 付箋のある2件（600秒と300秒）の中央値。付箋のない前のレビューは外す
        self::assertSame(450, $r['median_duration_sec']);
        self::assertSame(['started' => 4, 'with_pins' => 3, 'sent' => 3], $r['flow']);
        self::assertSame(['/register', '/'], array_column($r['screens'], 'path'));
        self::assertSame(['path' => '/register', 'pins' => 3, 'reviewers' => 2, 'fixed' => 1], $r['screens'][0]);
        // スクロールを引いて、見えていた範囲に対する割合にする。スマホの付箋は入れない
        self::assertSame(['path' => '/register', 'device' => 'pc', 'pins' => 2, 'points' => [[0.5, 0.5], [0.1, 0.1]]], $r['pin_map']);
        self::assertSame([[60, 1], [180, 0], [600, 2], [null, 1]], array_map(static fn ($t) => [$t['until_sec'], $t['pins']], $r['timing']));
        self::assertCount(8, $r['daily']);
        self::assertSame(3, array_sum(array_column($r['daily'], 'reviews')));
        // 文は返さない
        self::assertStringNotContainsString('ひみつの文', json_encode($r, JSON_UNESCAPED_UNICODE));

        $m = $this->insights()->show('a', $this->author, ['days' => '7', 'device' => 'mobile', 'pin_path' => '/register'])['reviews']['pin_map'];
        self::assertSame([[0.2, 0.8]], $m['points']);
    }

    public function testレビューがなければ空で返す(): void
    {
        $r = $this->insights()->show('a', $this->author, ['days' => 'all'])['reviews'];
        self::assertSame(0, $r['submitted']);
        self::assertNull($r['median_duration_sec']);
        self::assertNull($r['pin_map']);
        self::assertSame([], $r['daily']);
        self::assertSame([], $r['timing']);
    }
}
