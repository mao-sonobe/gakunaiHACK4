<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Analytics;

use DateTimeImmutable;
use Fbp\Service\Analytics\Survival;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

/** analysis/tests/test_survival.py と同じ例で、同じ結果になることを確かめる */
final class SurvivalTest extends TestCase
{
    private const START = '2026-12-01';

    /** 開始から n 日目 */
    private static function d(int $n): string
    {
        return (new DateTimeImmutable(self::START))->modify("{$n} days")->format('Y-m-d');
    }

    /** @param list<int> $activity */
    private static function outcome(array $activity, int $asOf): array
    {
        return Survival::outcome(self::START, array_map(self::d(...), $activity), self::d($asOf), 30);
    }

    public function testまだ30日たっていなければ打ち切り(): void
    {
        self::assertSame(['duration_days' => 40, 'stopped' => false], self::outcome([5, 20], 40));
    }

    public function test最後の活動から30日たったら最後の活動の日に止まった(): void
    {
        self::assertSame(['duration_days' => 20, 'stopped' => true], self::outcome([5, 20], 50));
    }

    public function testちょうど30日あいたら止まったとみなす(): void
    {
        self::assertSame(['duration_days' => 10, 'stopped' => true], self::outcome([10, 40], 45));
    }

    public function test29日のあいだなら続いている(): void
    {
        self::assertSame(['duration_days' => 45, 'stopped' => false], self::outcome([10, 39], 45));
    }

    public function test再開しても最初に止まった日で数える(): void
    {
        self::assertSame(['duration_days' => 3, 'stopped' => true], self::outcome([3, 60, 61], 70));
    }

    public function test活動がなくても開始の日は活動として数える(): void
    {
        self::assertSame(['duration_days' => 0, 'stopped' => true], self::outcome([], 30));
        self::assertSame(['duration_days' => 29, 'stopped' => false], self::outcome([], 29));
    }

    public function test開始より前と分析する日より後の活動は見ない(): void
    {
        self::assertSame(['duration_days' => 0, 'stopped' => true], self::outcome([-3, 100], 31));
    }

    public function test分析する日が開始より前ならエラー(): void
    {
        $this->expectException(InvalidArgumentException::class);
        self::outcome([], -1);
    }

    public function test日付の形が違えばエラー(): void
    {
        $this->expectException(InvalidArgumentException::class);
        Survival::outcome('2026-12-1', [], '2026-12-31', 30);
    }

    public function test全体の生存曲線(): void
    {
        // analysis の test_全体の生存曲線 と同じ：0日目と10日目に1つずつ止まり、60日目で1つ打ち切り
        $steps = Survival::kaplanMeier([
            self::outcome([10], 60),
            self::outcome([5, 30, 50], 60),
            self::outcome([], 60),
        ]);

        self::assertEqualsWithDelta(1.0, Survival::survivalAt($steps, -1), 1e-12);
        self::assertEqualsWithDelta(2 / 3, Survival::survivalAt($steps, 0), 1e-12);
        self::assertEqualsWithDelta(1 / 3, Survival::survivalAt($steps, 10), 1e-12);
        self::assertEqualsWithDelta(1 / 3, Survival::survivalAt($steps, 59), 1e-12);
        self::assertSame([0, 10], array_column($steps, 'day'));
        self::assertSame([3, 2], array_column($steps, 'at_risk'));
    }

    public function test同じ日の打ち切りは止まった作品より後に数える(): void
    {
        // 5日目に1つ止まり1つ打ち切り：分母は2のまま → 0.5
        $steps = Survival::kaplanMeier([
            ['duration_days' => 5, 'stopped' => true],
            ['duration_days' => 5, 'stopped' => false],
        ]);
        self::assertEqualsWithDelta(0.5, Survival::survivalAt($steps, 5), 1e-12);
    }

    public function test作品がなければ曲線は空(): void
    {
        self::assertSame([], Survival::kaplanMeier([]));
        self::assertSame(1.0, Survival::survivalAt([], 10));
    }

    public function testPython版と同じ結果になる(): void
    {
        $fixture = json_decode((string)file_get_contents(dirname(__DIR__, 2) . '/fixtures/survival_parity.json'), true);
        $outcomes = [];
        foreach ($fixture['projects'] as $p) {
            $o = Survival::outcome($p['started_on'], $p['activity_dates'], $fixture['as_of'], $fixture['inactive_days']);
            self::assertSame(['duration_days' => $p['duration_days'], 'stopped' => $p['stopped']], $o, $p['started_on']);
            $outcomes[] = $o;
        }
        $steps = Survival::kaplanMeier($outcomes);
        foreach ($fixture['survival_at'] as $day => $expected) {
            self::assertEqualsWithDelta($expected, Survival::survivalAt($steps, (int)$day), 1e-9, "{$day}日目");
        }
    }
}
