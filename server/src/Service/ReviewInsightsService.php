<?php

declare(strict_types=1);

namespace Fbp\Service;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Repository\ReviewInsightsRepository;
use Fbp\Support\Config;

/**
 * データタブの「レビューから分かること」（docs/10_analytics.mdの2.1、docs/04_api.mdのGET /projects/{slug}/insightsのreviews）。
 * ウィジェットを入れていない作品でも出せるように、レビューと付箋だけから数える。
 * 文や書いた人は返さず、数だけを返すので、解放のルール（ReviewPresenter）を通さない。まだ読めないレビューも数に入れる
 */
final class ReviewInsightsService
{
    public function __construct(private ReviewInsightsRepository $repo, private Config $config)
    {
    }

    /**
     * @param ?string $from 期間の始まり（UTC）。全期間ならnull
     * @return array<string, mixed>
     */
    public function summary(int $projectId, ?string $from, DateTimeImmutable $now): array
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
            'screens' => self::screens($sentPins),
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

    private static function sec(string $utc): int
    {
        return (new DateTimeImmutable($utc, new DateTimeZone('UTC')))->getTimestamp();
    }
}
