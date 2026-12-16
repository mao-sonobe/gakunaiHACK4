<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Analytics;

use Fbp\Service\Analytics\EffectMetrics;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

final class EffectMetricsTest extends TestCase
{
    private const AS_OF = '2026-12-31 00:00:00';

    private static function metrics(): EffectMetrics
    {
        return new EffectMetrics(30, 30, 14);
    }

    /** @param list<string> $activity @param list<string> $reviews */
    private static function project(string $started, array $activity = [], array $reviews = [], bool $linked = false, string $origin = 'hackathon'): array
    {
        return [
            'origin' => $origin,
            'started_at' => $started,
            'activity_at' => $activity,
            'reviews' => array_map(static fn (string $at, int $i) => ['submitted_at' => $at, 'reviewer_id' => 100 + $i], $reviews, array_keys($reviews)),
            'linked_update' => $linked,
        ];
    }

    public function testNoReviewMeansNoUpdateJudgement(): void
    {
        $o = self::metrics()->project(self::project('2026-12-01 00:00:00', ['2026-12-05 00:00:00']), self::AS_OF);
        $this->assertFalse($o['received_review']);
        $this->assertFalse($o['updated_broad']);
        $this->assertNull($o['days_to_update']);
    }

    public function testFirstActivityAfterFirstReview(): void
    {
        // 活動が最初のレビューより前（12/3）と後（12/12）。後の方だけを見る
        $o = self::metrics()->project(self::project(
            '2026-12-01 00:00:00',
            ['2026-12-03 00:00:00', '2026-12-12 12:00:00'],
            ['2026-12-05 10:00:00', '2026-12-08 00:00:00'],
        ), self::AS_OF);
        $this->assertTrue($o['received_review']);
        $this->assertTrue($o['updated_broad']);
        $this->assertSame(7, $o['days_to_update']);
    }

    public function testActivityAtSameTimeAsReviewIsNotAfter(): void
    {
        $o = self::metrics()->project(self::project('2026-12-01 00:00:00', ['2026-12-05 10:00:00'], ['2026-12-05 10:00:00']), self::AS_OF);
        $this->assertNull($o['days_to_update']);
        $this->assertFalse($o['updated_broad']);
    }

    public function testUpdateWindowBoundary(): void
    {
        $m = new EffectMetrics(30, 30, 14);
        // ちょうど30日後は「30日以内」
        $o = $m->project(self::project('2026-10-01 00:00:00', ['2026-11-04 00:00:00'], ['2026-10-05 00:00:00']), self::AS_OF);
        $this->assertTrue($o['updated_broad']);
        $this->assertSame(30, $o['days_to_update']);
        // 30日と1秒後は広く見たものに入らないが、4の日数には入る
        $o = $m->project(self::project('2026-10-01 00:00:00', ['2026-11-04 00:00:01'], ['2026-10-05 00:00:00']), self::AS_OF);
        $this->assertFalse($o['updated_broad']);
        $this->assertSame(30, $o['days_to_update']);
    }

    public function testConfirmedComesFromLinkedUpdate(): void
    {
        $o = self::metrics()->project(self::project('2026-12-01 00:00:00', [], ['2026-12-02 00:00:00'], true), self::AS_OF);
        $this->assertTrue($o['updated_confirmed']);
        $this->assertFalse($o['updated_broad']);
    }

    public function testMonthEligibilityAndActivity(): void
    {
        $m = self::metrics();
        // 開始から30日たっていない作品は、5の分母に入らない
        $young = $m->project(self::project('2026-12-15 00:00:00', ['2026-12-20 00:00:00']), self::AS_OF);
        $this->assertFalse($young['month_eligible']);
        $this->assertFalse($young['month_active']);
        // 30日を過ぎたあとに活動がある
        $kept = $m->project(self::project('2026-11-01 00:00:00', ['2026-12-10 00:00:00']), self::AS_OF);
        $this->assertTrue($kept['month_eligible']);
        $this->assertTrue($kept['month_active']);
        // 活動が30日目ちょうどまでしかない
        $stopped = $m->project(self::project('2026-11-01 00:00:00', ['2026-12-01 00:00:00']), self::AS_OF);
        $this->assertTrue($stopped['month_eligible']);
        $this->assertFalse($stopped['month_active']);
    }

    public function testIgnoresEventsAfterAsOf(): void
    {
        $o = self::metrics()->project(self::project('2026-11-01 00:00:00', ['2027-01-05 00:00:00'], ['2027-01-01 00:00:00']), self::AS_OF);
        $this->assertFalse($o['received_review']);
        $this->assertFalse($o['month_active']);
    }

    public function testSummarize(): void
    {
        $projects = [
            // レビューの3日後に更新、ひも付けあり、1か月後も活動
            self::project('2026-11-01 00:00:00', ['2026-11-13 00:00:00', '2026-12-20 00:00:00'], ['2026-11-10 00:00:00', '2026-11-11 00:00:00'], true),
            // レビューの10日後に更新
            self::project('2026-11-01 00:00:00', ['2026-11-20 00:00:00'], ['2026-11-10 00:00:00'], false, 'course'),
            // レビューを受けたが、まだ更新がない
            self::project('2026-12-10 00:00:00', [], ['2026-12-12 00:00:00']),
            // レビューなし
            self::project('2026-12-20 00:00:00'),
        ];
        $s = self::metrics()->summarize($projects, self::AS_OF);
        $this->assertSame(['count' => 4, 'by_origin' => ['course' => 1, 'hackathon' => 3]], $s['projects']);
        // レビューは4件。書いた人は reviewer_id 100 と 101 の2人。作品ごとは 2, 1, 1, 0 で中央値1
        $this->assertSame(['count' => 4, 'reviewers' => 2, 'median_per_project' => 1.0], $s['reviews']);
        $this->assertSame(['confirmed' => 1, 'broad' => 2, 'received_review' => 3, 'broad_rate' => 2 / 3], $s['updated_after_review']);
        $this->assertSame(['median' => 6.5, 'updated' => 2, 'not_yet' => 1], $s['days_to_update']);
        $this->assertSame(['active' => 1, 'eligible' => 2, 'rate' => 0.5], $s['active_after_month']);
    }

    public function testSummarizeEmpty(): void
    {
        $s = self::metrics()->summarize([], self::AS_OF);
        $this->assertSame(0, $s['projects']['count']);
        $this->assertNull($s['reviews']['median_per_project']);
        $this->assertNull($s['updated_after_review']['broad_rate']);
        $this->assertNull($s['days_to_update']['median']);
        $this->assertNull($s['active_after_month']['rate']);
    }

    public function testPostUnlock(): void
    {
        $out = self::metrics()->postUnlock([
            // 12/1に初めてクレジットになるレビューを書き、そのあと2件。12/1の1件は分母に入り、分子に入らない
            'a' => [
                ['submitted_at' => '2026-11-28 00:00:00', 'counts_for_credit' => false],
                ['submitted_at' => '2026-12-01 00:00:00', 'counts_for_credit' => true],
                ['submitted_at' => '2026-12-05 00:00:00', 'counts_for_credit' => true],
                ['submitted_at' => '2026-12-06 00:00:00', 'counts_for_credit' => false],
            ],
            // 1件書いて止まった。解放から14日たっていない
            'b' => [['submitted_at' => '2026-12-25 00:00:00', 'counts_for_credit' => true]],
            // クレジットになるレビューがない（まだ解放されていない）
            'c' => [['submitted_at' => '2026-12-02 00:00:00', 'counts_for_credit' => false]],
        ], self::AS_OF);
        $this->assertSame(['unlocked_at' => '2026-12-01 00:00:00', 'written' => 4, 'after_unlock' => 2], $out['teams']['a']);
        $this->assertSame(['unlocked_at' => '2026-12-25 00:00:00', 'written' => 1, 'after_unlock' => 0], $out['teams']['b']);
        $this->assertSame(['unlocked_at' => null, 'written' => 1, 'after_unlock' => 0], $out['teams']['c']);
        $this->assertSame(['written' => 6, 'after_unlock' => 2, 'rate' => 2 / 6], $out['total']);
        // 解放から14日以上たったのは a だけ
        $this->assertSame(['teams' => 1, 'written' => 4, 'after_unlock' => 2, 'rate' => 0.5], $out['settled']);
    }

    public function testMedian(): void
    {
        $this->assertNull(EffectMetrics::median([]));
        $this->assertSame(3.0, EffectMetrics::median([5, 1, 3]));
        $this->assertSame(2.5, EffectMetrics::median([4, 1, 3, 2]));
    }

    public function testFromSettings(): void
    {
        $values = ['metrics.update_window_days' => 7];
        $m = EffectMetrics::fromSettings(static fn (string $key, mixed $default) => $values[$key] ?? $default);
        $o = $m->project(self::project('2026-12-01 00:00:00', ['2026-12-15 00:00:00'], ['2026-12-02 00:00:00']), self::AS_OF);
        $this->assertFalse($o['updated_broad']);
        $this->assertSame(13, $o['days_to_update']);
    }

    public function testFromSettingsRejectsNonInteger(): void
    {
        $this->expectException(InvalidArgumentException::class);
        EffectMetrics::fromSettings(static fn (string $key, mixed $default) => $key === 'metrics.month_days' ? '30' : $default);
    }

    public function testRejectsBadDate(): void
    {
        $this->expectException(InvalidArgumentException::class);
        self::metrics()->project(self::project('not a date'), self::AS_OF);
    }
}
