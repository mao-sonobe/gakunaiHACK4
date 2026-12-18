<?php

declare(strict_types=1);

namespace Fbp\Service;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Http\HttpException;
use Fbp\Repository\BehaviorRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * 作者が見る行動ログの集計（GET /projects/{slug}/insights、docs/10_analytics.mdの2.1と6章）。
 * 作品のメンバーだけが見られる。人ごとの記録は返さず、集計した数だけを返す。
 * 集計表（behavior_daily）を作る定期処理はまだないので、生のイベントから毎回数える。
 * ウィジェットのない作品のために、レビューと付箋から数えたもの（reviews）も一緒に返す
 */
final class InsightsService
{
    private const PERIODS = ['7' => 7, '30' => 30, 'all' => null];

    public function __construct(
        private ProjectRepository $projects,
        private BehaviorRepository $behavior,
        private Config $config,
        private Clock $clock,
        private ReviewInsightsService $reviewInsights,
    ) {
    }

    /**
     * @param array<string, mixed> $user @param array<string, string> $q days（7、30、all）、path、device（pc、mobile）、pin_path
     * @return array<string, mixed>
     */
    public function show(string $slug, array $user, array $q): array
    {
        $p = $this->projects->findBySlug($slug);
        if ($p === null || $this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        $periodKey = (string)($q['days'] ?? '30');
        if (!array_key_exists($periodKey, self::PERIODS)) {
            throw HttpException::validation(['days' => '期間は7、30、allのどれかです']);
        }
        $device = (string)($q['device'] ?? 'pc');
        if (!in_array($device, ['pc', 'mobile'], true)) {
            throw HttpException::validation(['device' => 'pcかmobileです']);
        }
        $days = self::PERIODS[$periodKey];
        $now = $this->clock->now();
        $from = $days === null ? null : $now->modify("-{$days} days")->format('Y-m-d H:i:s.v');

        $sessions = $this->behavior->sessionsSince((int)$p['id'], $from);
        $limit = $this->config->int('insights.max_events');
        $events = $this->behavior->eventsSince((int)$p['id'], $from, $limit + 1);
        $truncated = count($events) > $limit;
        if ($truncated) {
            // 新しいほうから読んでいるので、いちばん古い1件を落とす
            array_shift($events);
        }
        $bySession = [];
        foreach ($events as $e) {
            $bySession[(int)$e['session_id']][] = $e;
        }

        $pages = $this->pages($bySession);
        $heatPath = isset($q['path']) && $q['path'] !== '' ? (string)$q['path'] : ($pages[0]['path'] ?? null);

        return [
            'period' => [
                'days' => $periodKey,
                'from' => $from === null ? ($sessions === [] ? null : self::jstDate($sessions[0]['started_at'])) : self::jstDate($from),
                'to' => self::jstDate($now->format('Y-m-d H:i:s')),
            ],
            'tracking_enabled' => (int)$p['tracking_enabled'] === 1,
            'truncated' => $truncated,
            'sessions' => count($sessions),
            'reviewer_sessions' => count(array_filter($sessions, static fn ($s) => $s['review_id'] !== null)),
            'avg_session_sec' => $this->avgSessionSec($sessions, $bySession),
            'devices' => self::devices($sessions),
            'daily' => $this->daily($sessions, $from, $now),
            'pages' => $pages,
            'funnel' => $this->funnel($bySession, $pages),
            'dead_clicks' => $this->deadClicks($bySession),
            'heatmap' => $heatPath === null ? null : $this->heatmap($bySession, $sessions, $heatPath, $device),
            'reviews' => $this->reviewInsights->summary((int)$p['id'], $from, $now, $device, isset($q['pin_path']) ? (string)$q['pin_path'] : null),
        ];
    }

    /**
     * 1回あたりの滞在時間。ブラウザが付けたイベントの時刻の、最初から最後まで。
     * セッションの時刻（started_at、last_seen_at）はサーバーが受け取った時刻なので、まとめて送られると0秒になる。イベントがないときだけそれを使う
     * @param list<array<string, mixed>> $sessions @param array<int, list<array<string, mixed>>> $bySession
     */
    private function avgSessionSec(array $sessions, array $bySession): ?int
    {
        $max = $this->config->int('insights.max_duration_sec');
        $secs = [];
        foreach ($sessions as $s) {
            $events = $bySession[$s['id']] ?? [];
            [$first, $last] = $events === []
                ? [$s['started_at'], $s['last_seen_at']]
                : [(string)$events[0]['occurred_at'], (string)$events[count($events) - 1]['occurred_at']];
            $sec = (int)round((self::ms($last) - self::ms($first)) / 1000);
            if ($sec <= $max) {
                $secs[] = $sec;
            }
        }
        return $secs === [] ? null : (int)round(array_sum($secs) / count($secs));
    }

    /** @param list<array<string, mixed>> $sessions @return array<string, int> */
    private static function devices(array $sessions): array
    {
        $out = ['pc' => 0, 'mobile' => 0, 'tablet' => 0, 'unknown' => 0];
        foreach ($sessions as $s) {
            $out[$s['device_type']] = ($out[$s['device_type']] ?? 0) + 1;
        }
        return $out;
    }

    /** 日本時間の日ごとのセッション数。セッションのない日も0で並べる @param list<array<string, mixed>> $sessions @return list<array{date: string, sessions: int}> */
    private function daily(array $sessions, ?string $from, DateTimeImmutable $now): array
    {
        if ($sessions === [] && $from === null) {
            return [];
        }
        $counts = [];
        foreach ($sessions as $s) {
            $d = self::jstDate($s['started_at']);
            $counts[$d] = ($counts[$d] ?? 0) + 1;
        }
        $jst = new DateTimeZone('Asia/Tokyo');
        $day = (new DateTimeImmutable($from ?? $sessions[0]['started_at'], new DateTimeZone('UTC')))->setTimezone($jst)->setTime(0, 0);
        $last = $now->setTimezone($jst)->setTime(0, 0);
        $out = [];
        while ($day <= $last) {
            $d = $day->format('Y-m-d');
            $out[] = ['date' => $d, 'sessions' => $counts[$d] ?? 0];
            $day = $day->modify('+1 day');
        }
        return $out;
    }

    /**
     * 画面ごとの表（docs/10_analytics.mdの2.1）。セッション数の多い順
     * @param array<int, list<array<string, mixed>>> $bySession @return list<array<string, mixed>>
     */
    private function pages(array $bySession): array
    {
        $maxMs = $this->config->int('insights.max_duration_sec') * 1000;
        $acc = [];
        foreach ($bySession as $events) {
            $seen = [];
            $scroll = [];
            $last = null;
            foreach ($events as $e) {
                $path = (string)$e['page_path'];
                $acc[$path] ??= ['sessions' => 0, 'pageviews' => 0, 'durations' => [], 'scrolls' => [], 'exits' => 0, 'clicks' => 0, 'errors' => 0];
                $a = &$acc[$path];
                switch ($e['type']) {
                    case 'pageview':
                        $a['pageviews']++;
                        $seen[$path] = true;
                        $last = $path;
                        break;
                    case 'leave':
                        if ($e['duration_ms'] !== null && (int)$e['duration_ms'] <= $maxMs) {
                            $a['durations'][] = (int)$e['duration_ms'];
                        }
                        break;
                    case 'scroll':
                        $scroll[$path] = max($scroll[$path] ?? 0, (int)$e['scroll_depth']);
                        break;
                    case 'click':
                        $a['clicks']++;
                        break;
                    case 'error':
                        $a['errors']++;
                        break;
                }
                unset($a);
            }
            foreach (array_keys($seen) as $path) {
                $acc[$path]['sessions']++;
            }
            foreach ($scroll as $path => $depth) {
                $acc[$path]['scrolls'][] = $depth;
            }
            if ($last !== null) {
                $acc[$last]['exits']++;
            }
        }
        $out = [];
        foreach ($acc as $path => $a) {
            if ($a['sessions'] === 0) {
                // 見たことの分からない画面（pageviewが期間の外）は表に出さない
                continue;
            }
            $out[] = [
                'path' => (string)$path,
                'sessions' => $a['sessions'],
                'pageviews' => $a['pageviews'],
                'avg_duration_sec' => $a['durations'] === [] ? null : (int)round(array_sum($a['durations']) / count($a['durations']) / 1000),
                'avg_scroll_depth' => $a['scrolls'] === [] ? null : (int)round(array_sum($a['scrolls']) / count($a['scrolls'])),
                'exit_rate' => round($a['exits'] / $a['sessions'], 2),
                'clicks' => $a['clicks'],
                'errors' => $a['errors'],
            ];
        }
        usort($out, static fn ($x, $y) => [$y['sessions'], $x['path']] <=> [$x['sessions'], $y['path']]);
        return $out;
    }

    /**
     * ファネル。主な画面の順番の設定はまだないので、セッション数の多い順に並べ、
     * 前の画面をすべて見たセッションのうち、その画面も見た数を数える
     * @param array<int, list<array<string, mixed>>> $bySession @param list<array<string, mixed>> $pages
     * @return list<array{path: string, sessions: int}>
     */
    private function funnel(array $bySession, array $pages): array
    {
        $steps = array_slice(array_column($pages, 'path'), 0, $this->config->int('insights.funnel_steps'));
        $seen = [];
        foreach ($bySession as $sid => $events) {
            foreach ($events as $e) {
                if ($e['type'] === 'pageview') {
                    $seen[$sid][(string)$e['page_path']] = true;
                }
            }
        }
        $out = [];
        $alive = array_keys($seen);
        foreach ($steps as $path) {
            $alive = array_values(array_filter($alive, static fn ($sid) => isset($seen[$sid][$path])));
            $out[] = ['path' => $path, 'sessions' => count($alive)];
        }
        return $out;
    }

    /**
     * 空振りクリック（docs/10_analytics.mdの2.1）：1セッションで同じ要素を何回も押し、
     * 最後に押してから一定の秒数のうちに画面が変わらなかったもの。画面と要素ごとに、起きたセッションの数を数える
     * @param array<int, list<array<string, mixed>>> $bySession @return list<array{path: string, selector: string, sessions: int}>
     */
    private function deadClicks(array $bySession): array
    {
        $min = $this->config->int('insights.dead_click_min');
        $windowMs = $this->config->int('insights.dead_click_window_sec') * 1000;
        $count = [];
        foreach ($bySession as $events) {
            $clicks = [];
            $views = [];
            foreach ($events as $e) {
                if ($e['type'] === 'click' && $e['selector'] !== null && $e['selector'] !== '') {
                    $key = $e['page_path'] . "\n" . $e['selector'];
                    $clicks[$key][] = self::ms((string)$e['occurred_at']);
                } elseif ($e['type'] === 'pageview') {
                    $views[] = self::ms((string)$e['occurred_at']);
                }
            }
            foreach ($clicks as $key => $times) {
                if (count($times) < $min) {
                    continue;
                }
                $lastClick = max($times);
                $moved = false;
                foreach ($views as $v) {
                    if ($v > $lastClick && $v <= $lastClick + $windowMs) {
                        $moved = true;
                        break;
                    }
                }
                if (!$moved) {
                    $count[$key] = ($count[$key] ?? 0) + 1;
                }
            }
        }
        arsort($count);
        $out = [];
        foreach (array_slice($count, 0, 10, true) as $key => $n) {
            [$path, $selector] = explode("\n", (string)$key, 2);
            $out[] = ['path' => $path, 'selector' => $selector, 'sessions' => $n];
        }
        return $out;
    }

    /**
     * ヒートマップ（docs/10_analytics.mdの6章）。PCとスマートフォンは分けて数える。タブレットはスマートフォンに入れる
     * @param array<int, list<array<string, mixed>>> $bySession @param list<array<string, mixed>> $sessions
     * @return array{path: string, device: string, grid: int, cells: list<array{0: int, 1: int, 2: int}>, clicks: int}
     */
    private function heatmap(array $bySession, array $sessions, string $path, string $device): array
    {
        $grid = $this->config->int('insights.heatmap_grid');
        $class = [];
        foreach ($sessions as $s) {
            $class[$s['id']] = in_array($s['device_type'], ['mobile', 'tablet'], true) ? 'mobile' : 'pc';
        }
        $cells = [];
        $total = 0;
        foreach ($bySession as $sid => $events) {
            if (($class[$sid] ?? 'pc') !== $device) {
                continue;
            }
            foreach ($events as $e) {
                if ($e['type'] !== 'click' || $e['page_path'] !== $path || $e['x_ratio'] === null) {
                    continue;
                }
                $x = min($grid - 1, (int)floor((float)$e['x_ratio'] * $grid));
                $y = min($grid - 1, (int)floor((float)$e['y_ratio'] * $grid));
                $cells["{$x},{$y}"] = ($cells["{$x},{$y}"] ?? 0) + 1;
                $total++;
            }
        }
        $out = [];
        foreach ($cells as $k => $n) {
            [$x, $y] = array_map('intval', explode(',', (string)$k));
            $out[] = [$x, $y, $n];
        }
        usort($out, static fn ($a, $b) => [$a[1], $a[0]] <=> [$b[1], $b[0]]);
        return ['path' => $path, 'device' => $device, 'grid' => $grid, 'cells' => $out, 'clicks' => $total];
    }

    private static function ms(string $utc): int
    {
        $d = new DateTimeImmutable($utc, new DateTimeZone('UTC'));
        return (int)$d->format('Uv');
    }

    private static function jstDate(string $utc): string
    {
        return (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->setTimezone(new DateTimeZone('Asia/Tokyo'))->format('Y-m-d');
    }
}
