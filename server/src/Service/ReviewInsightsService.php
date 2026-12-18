<?php

declare(strict_types=1);

namespace Fbp\Service;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Repository\ReviewInsightsRepository;
use Fbp\Support\Config;

/**
 * データタブの「レビューから分かること」（docs/10_analytics.mdの2.1と6.1、docs/04_api.mdのGET /projects/{slug}/insightsのreviews）。
 * ウィジェットを入れていない作品でも出せるように、レビューと付箋だけから数える。
 * 文や書いた人は返さず、数と位置だけを返すので、解放のルール（ReviewPresenter）を通さない。まだ読めないレビューも数に入れる
 */
final class ReviewInsightsService
{
    public function __construct(private ReviewInsightsRepository $repo, private Config $config)
    {
    }

    /**
     * @param ?string $from 期間の始まり（UTC）。全期間ならnull @param string $device pcかmobile（付箋の場所に使う）
     * @return array<string, mixed>
     */
    public function summary(int $projectId, ?string $from, DateTimeImmutable $now, string $device, ?string $pinPath): array
    {
        $reviews = $this->repo->reviewsSince($projectId, $from);
        $pins = $this->repo->pinsSince($projectId, $from);

        $pinsByReview = [];
        foreach ($pins as $p) {
            $pinsByReview[(int)$p['review_id']][] = $p;
        }
        // 期間内に作られたもの（流れと書きかけ）と、期間内に届いたもの（ほかの数）に分ける
        $started = array_values(array_filter($reviews, static fn ($r) => $from === null || $r['created_at'] >= $from));
        $sent = array_values(array_filter($reviews, static fn ($r) => $r['status'] === 'submitted' && $r['submitted_at'] !== null
            && ($from === null || $r['submitted_at'] >= $from)));
        usort($sent, static fn ($a, $b) => $a['submitted_at'] <=> $b['submitted_at']);
        $sentById = [];
        foreach ($sent as $r) {
            $sentById[(int)$r['id']] = $r;
        }
        $sentPins = array_values(array_filter($pins, static fn ($p) => isset($sentById[(int)$p['review_id']])));

        $screens = self::screens($sentPins);
        $mapPath = $pinPath !== null && $pinPath !== '' ? $pinPath : ($screens[0]['path'] ?? null);

        return [
            'submitted' => count($sent),
            'drafts' => count(array_filter($started, static fn ($r) => $r['status'] === 'draft')),
            'devices' => self::devices($sent),
            'pins' => count($sentPins),
            'fixed_pins' => count(array_filter($sentPins, static fn ($p) => $p['fixed_at'] !== null)),
            'median_duration_sec' => $this->medianDuration($sent, $pinsByReview),
            'flow' => [
                'started' => count($started),
                'with_pins' => count(array_filter($started, static fn ($r) => isset($pinsByReview[(int)$r['id']]))),
                'sent' => count(array_filter($started, static fn ($r) => $r['status'] === 'submitted')),
            ],
            'daily' => self::daily($sent, $from, $now),
            'screens' => $screens,
            'pin_map' => $mapPath === null ? null : self::pinMap($sentPins, $sentById, $mapPath, $device),
            'timing' => $this->timing($sentPins, $sentById),
        ];
    }

    /** @param list<array<string, mixed>> $reviews @return array{pc: int, mobile: int, tablet: int, unknown: int} */
    private static function devices(array $reviews): array
    {
        $out = ['pc' => 0, 'mobile' => 0, 'tablet' => 0, 'unknown' => 0];
        foreach ($reviews as $r) {
            $out[$r['device_type']] = ($out[$r['device_type']] ?? 0) + 1;
        }
        return $out;
    }

    /**
     * 始めてから送るまでの時間の中央値。付箋のないレビュー（前の文章の欄で書かれたもの）は、始めた時刻が送った時刻と同じなので外す
     * @param list<array<string, mixed>> $sent @param array<int, list<array<string, mixed>>> $pinsByReview
     */
    private function medianDuration(array $sent, array $pinsByReview): ?int
    {
        $max = $this->config->int('insights.review_duration_max_sec');
        $secs = [];
        foreach ($sent as $r) {
            if (!isset($pinsByReview[(int)$r['id']])) {
                continue;
            }
            $sec = self::sec($r['submitted_at']) - self::sec($r['created_at']);
            if ($sec >= 0 && $sec <= $max) {
                $secs[] = $sec;
            }
        }
        if ($secs === []) {
            return null;
        }
        sort($secs);
        $n = count($secs);
        $mid = intdiv($n, 2);
        return $n % 2 === 1 ? $secs[$mid] : intdiv($secs[$mid - 1] + $secs[$mid], 2);
    }

    /** 日本時間の日ごとに届いたレビューの数。届かなかった日も0で並べる @param list<array<string, mixed>> $sent @return list<array{date: string, reviews: int}> */
    private static function daily(array $sent, ?string $from, DateTimeImmutable $now): array
    {
        if ($sent === [] && $from === null) {
            return [];
        }
        $jst = new DateTimeZone('Asia/Tokyo');
        $counts = [];
        foreach ($sent as $r) {
            $d = (new DateTimeImmutable($r['submitted_at'], new DateTimeZone('UTC')))->setTimezone($jst)->format('Y-m-d');
            $counts[$d] = ($counts[$d] ?? 0) + 1;
        }
        $day = (new DateTimeImmutable($from ?? $sent[0]['submitted_at'], new DateTimeZone('UTC')))->setTimezone($jst)->setTime(0, 0);
        $last = $now->setTimezone($jst)->setTime(0, 0);
        $out = [];
        while ($day <= $last) {
            $d = $day->format('Y-m-d');
            $out[] = ['date' => $d, 'reviews' => $counts[$d] ?? 0];
            $day = $day->modify('+1 day');
        }
        return $out;
    }

    /** 画面ごとの付箋。枚数の多い順 @param list<array<string, mixed>> $pins @return list<array{path: string, pins: int, reviewers: int, fixed: int}> */
    private static function screens(array $pins): array
    {
        $by = [];
        foreach ($pins as $p) {
            $path = (string)$p['page_path'];
            $by[$path] ??= ['path' => $path, 'pins' => 0, 'reviews' => [], 'fixed' => 0];
            $by[$path]['pins']++;
            $by[$path]['reviews'][(int)$p['review_id']] = true;
            if ($p['fixed_at'] !== null) {
                $by[$path]['fixed']++;
            }
        }
        $out = array_map(static fn ($s) => ['path' => $s['path'], 'pins' => $s['pins'], 'reviewers' => count($s['reviews']), 'fixed' => $s['fixed']], array_values($by));
        usort($out, static fn ($a, $b) => [$b['pins'], $a['path']] <=> [$a['pins'], $b['path']]);
        return $out;
    }

    /**
     * 付箋の場所（docs/10_analytics.mdの6.1）。見えていた範囲に対する割合の点。範囲の外は数えない
     * @param list<array<string, mixed>> $pins @param array<int, array<string, mixed>> $sentById
     * @return array{path: string, device: string, pins: int, points: list<array{0: float, 1: float}>}
     */
    private static function pinMap(array $pins, array $sentById, string $path, string $device): array
    {
        $points = [];
        foreach ($pins as $p) {
            $type = $sentById[(int)$p['review_id']]['device_type'];
            $class = in_array($type, ['mobile', 'tablet'], true) ? 'mobile' : 'pc';
            if ($p['page_path'] !== $path || $class !== $device || (int)$p['viewport_w'] <= 0 || (int)$p['viewport_h'] <= 0) {
                continue;
            }
            $x = ((int)$p['page_x'] - (int)$p['scroll_x']) / (int)$p['viewport_w'];
            $y = ((int)$p['page_y'] - (int)$p['scroll_y']) / (int)$p['viewport_h'];
            if ($x < 0 || $x > 1 || $y < 0 || $y > 1) {
                continue;
            }
            $points[] = [round($x, 3), round($y, 3)];
        }
        return ['path' => $path, 'device' => $device, 'pins' => count($points), 'points' => $points];
    }

    /**
     * 付箋が、レビューを始めてから何秒後に貼られたか。区切りごとの枚数で、最後の段（until_secがnull）は最後の区切りより後
     * @param list<array<string, mixed>> $pins @param array<int, array<string, mixed>> $sentById
     * @return list<array{until_sec: ?int, pins: int}>
     */
    private function timing(array $pins, array $sentById): array
    {
        $bounds = $this->config->ints('insights.pin_timing_buckets_sec');
        sort($bounds);
        $out = array_map(static fn ($b) => ['until_sec' => $b, 'pins' => 0], $bounds);
        $out[] = ['until_sec' => null, 'pins' => 0];
        if ($pins === []) {
            return [];
        }
        foreach ($pins as $p) {
            $sec = max(0, self::sec($p['created_at']) - self::sec($sentById[(int)$p['review_id']]['created_at']));
            $i = 0;
            while ($i < count($bounds) && $sec >= $bounds[$i]) {
                $i++;
            }
            $out[$i]['pins']++;
        }
        return $out;
    }

    private static function sec(string $utc): int
    {
        return (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->getTimestamp();
    }
}
