<?php

declare(strict_types=1);

namespace Fbp\Service\Analytics;

use DateTimeImmutable;
use DateTimeZone;
use InvalidArgumentException;

/**
 * 効果の測り方の5つの数字（docs/10_analytics.md の2.3、Issue #30）と、2の内訳「解放のあとに書かれたレビューの割合」。
 *
 * DBには触らない。数える対象（公開中で削除されていない作品、運営の作品を除く、提出済みのレビュー）は、集める側で絞ってから渡す。
 * 日時はすべてUTCの 'Y-m-d H:i:s'（ミリ秒付きでもよい）。
 */
final class EffectMetrics
{
    /** settings のキーと初期値（docs/03_database.md の3.19） */
    public const SETTINGS = [
        // 3と2.2：最初のレビューからこの日数のうちに活動があれば「更新された」（広く見たもの）
        'metrics.update_window_days' => 30,
        // 5：開始からこの日数を過ぎたあとに活動があれば「1か月後も更新がある」
        'metrics.month_days' => 30,
        // 2の内訳：解放からこの日数以上たったチームだけに絞った数字も出す
        'metrics.unlock_min_days' => 14,
    ];

    private const SECONDS_PER_DAY = 86400;

    public function __construct(
        private int $updateWindowDays,
        private int $monthDays,
        private int $unlockMinDays,
    ) {
        if ($updateWindowDays < 1 || $monthDays < 1 || $unlockMinDays < 0) {
            throw new InvalidArgumentException('指標の日数は1日以上（解放からの日数は0日以上）にしてください');
        }
    }

    /**
     * settings の値から作る。$get はキーと初期値を受け取り、値を返す（SettingsRepository::get と同じ形）
     * @param callable(string, mixed): mixed $get
     */
    public static function fromSettings(callable $get): self
    {
        $v = [];
        foreach (self::SETTINGS as $key => $default) {
            $value = $get($key, $default);
            if (!is_int($value)) {
                throw new InvalidArgumentException("settings の {$key} は整数にしてください");
            }
            $v[] = $value;
        }
        return new self(...$v);
    }

    /**
     * 1作品の、3〜5の判定
     *
     * @param array{
     *   started_at: string,
     *   activity_at: list<string>,
     *   reviews: list<array{submitted_at: string, reviewer_id: int}>,
     *   linked_update: bool
     * } $p started_at は開始（登録日、ハッカソン作品はハッカソンの最終日）、activity_at はコミットと更新ログの日時、
     *      linked_update はレビューにひも付けた更新ログ（update_log_reviews）が1件以上あるか
     * @return array{
     *   received_review: bool, updated_confirmed: bool, updated_broad: bool,
     *   days_to_update: int|null, month_eligible: bool, month_active: bool
     * }
     */
    public function project(array $p, string $asOf): array
    {
        $now = self::ts($asOf);
        $start = self::ts($p['started_at']);
        $activity = array_values(array_filter(array_map([self::class, 'ts'], $p['activity_at']), static fn (int $t) => $t <= $now));
        sort($activity);
        $reviews = array_values(array_filter(array_map(static fn (array $r) => self::ts($r['submitted_at']), $p['reviews']), static fn (int $t) => $t <= $now));
        sort($reviews);

        $firstReview = $reviews[0] ?? null;
        $daysToUpdate = null;
        $updatedBroad = false;
        if ($firstReview !== null) {
            // 4：最初のレビューより後の、最初の活動
            foreach ($activity as $t) {
                if ($t > $firstReview) {
                    $daysToUpdate = intdiv($t - $firstReview, self::SECONDS_PER_DAY);
                    $updatedBroad = $t - $firstReview <= $this->updateWindowDays * self::SECONDS_PER_DAY;
                    break;
                }
            }
        }
        $monthAt = $start + $this->monthDays * self::SECONDS_PER_DAY;
        return [
            'received_review' => $firstReview !== null,
            'updated_confirmed' => $p['linked_update'],
            'updated_broad' => $updatedBroad,
            'days_to_update' => $daysToUpdate,
            'month_eligible' => $now >= $monthAt,
            'month_active' => $now >= $monthAt && array_filter($activity, static fn (int $t) => $t > $monthAt) !== [],
        ];
    }

    /**
     * 5つの数字をまとめる
     *
     * @param list<array{
     *   origin: string, started_at: string, activity_at: list<string>,
     *   reviews: list<array{submitted_at: string, reviewer_id: int}>, linked_update: bool
     * }> $projects
     * @return array<string, mixed>
     */
    public function summarize(array $projects, string $asOf): array
    {
        $byOrigin = [];
        $reviewCounts = [];
        $reviewers = [];
        $received = $confirmed = $broad = $notYet = $eligible = $active = 0;
        $days = [];
        foreach ($projects as $p) {
            $byOrigin[$p['origin']] = ($byOrigin[$p['origin']] ?? 0) + 1;
            $mine = array_filter($p['reviews'], static fn (array $r) => self::ts($r['submitted_at']) <= self::ts($asOf));
            $reviewCounts[] = count($mine);
            foreach ($mine as $r) {
                $reviewers[$r['reviewer_id']] = true;
            }
            $o = $this->project($p, $asOf);
            $received += $o['received_review'] ? 1 : 0;
            $confirmed += $o['updated_confirmed'] ? 1 : 0;
            $broad += $o['updated_broad'] ? 1 : 0;
            if ($o['days_to_update'] !== null) {
                $days[] = $o['days_to_update'];
            } elseif ($o['received_review']) {
                $notYet++;
            }
            $eligible += $o['month_eligible'] ? 1 : 0;
            $active += $o['month_active'] ? 1 : 0;
        }
        ksort($byOrigin);
        return [
            'projects' => ['count' => count($projects), 'by_origin' => $byOrigin],
            'reviews' => [
                'count' => array_sum($reviewCounts),
                'reviewers' => count($reviewers),
                'median_per_project' => self::median($reviewCounts),
            ],
            'updated_after_review' => [
                'confirmed' => $confirmed,
                'broad' => $broad,
                'received_review' => $received,
                // 2.2の「レビュー後に更新された作品の割合」
                'broad_rate' => self::rate($broad, $received),
            ],
            'days_to_update' => [
                'median' => self::median($days),
                'updated' => count($days),
                // まだ更新がない作品。中央値は更新があった作品だけなので、必ず並べて見せる（2.3の注意）
                'not_yet' => $notYet,
            ],
            'active_after_month' => [
                'active' => $active,
                'eligible' => $eligible,
                'rate' => self::rate($active, $eligible),
            ],
        ];
    }

    /**
     * 2の内訳：解放のあとに書かれたレビューの割合
     *
     * @param array<string, list<array{submitted_at: string, counts_for_credit: bool}>> $teams
     *   チームごとに、メンバーがメンバーになったあとに、ほかの作品に提出したレビュー
     * @return array{
     *   teams: array<string, array{unlocked_at: string|null, written: int, after_unlock: int}>,
     *   total: array{written: int, after_unlock: int, rate: float|null},
     *   settled: array{teams: int, written: int, after_unlock: int, rate: float|null}
     * } settled は解放から unlock_min_days 日以上たったチームだけ
     */
    public function postUnlock(array $teams, string $asOf): array
    {
        $now = self::ts($asOf);
        $out = [];
        $total = ['written' => 0, 'after_unlock' => 0];
        $settled = ['teams' => 0, 'written' => 0, 'after_unlock' => 0];
        foreach ($teams as $team => $reviews) {
            $times = [];
            $unlock = null;
            foreach ($reviews as $r) {
                $t = self::ts($r['submitted_at']);
                if ($t > $now) {
                    continue;
                }
                $times[] = $t;
                if ($r['counts_for_credit'] && ($unlock === null || $t < $unlock)) {
                    $unlock = $t;
                }
            }
            // 解放を決めた1件目は分母に入り、分子に入らない
            $after = $unlock === null ? 0 : count(array_filter($times, static fn (int $t) => $t > $unlock));
            $out[(string)$team] = [
                'unlocked_at' => $unlock === null ? null : gmdate('Y-m-d H:i:s', $unlock),
                'written' => count($times),
                'after_unlock' => $after,
            ];
            $total['written'] += count($times);
            $total['after_unlock'] += $after;
            if ($unlock !== null && $now - $unlock >= $this->unlockMinDays * self::SECONDS_PER_DAY) {
                $settled['teams']++;
                $settled['written'] += count($times);
                $settled['after_unlock'] += $after;
            }
        }
        return [
            'teams' => $out,
            'total' => $total + ['rate' => self::rate($total['after_unlock'], $total['written'])],
            'settled' => $settled + ['rate' => self::rate($settled['after_unlock'], $settled['written'])],
        ];
    }

    /** @param list<int|float> $values */
    public static function median(array $values): ?float
    {
        if ($values === []) {
            return null;
        }
        sort($values);
        $n = count($values);
        $mid = intdiv($n, 2);
        return $n % 2 === 1 ? (float)$values[$mid] : ($values[$mid - 1] + $values[$mid]) / 2;
    }

    private static function rate(int $numerator, int $denominator): ?float
    {
        return $denominator === 0 ? null : $numerator / $denominator;
    }

    private static function ts(string $at): int
    {
        try {
            return (new DateTimeImmutable($at, new DateTimeZone('UTC')))->getTimestamp();
        } catch (\Exception) {
            throw new InvalidArgumentException("日時が読めません: {$at}");
        }
    }
}
