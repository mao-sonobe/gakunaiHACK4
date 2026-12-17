<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Reminder;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Service\Reminder\ReminderPolicy;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

final class ReminderPolicyTest extends TestCase
{
    private static function at(string $s): DateTimeImmutable
    {
        return new DateTimeImmutable($s, new DateTimeZone('UTC'));
    }

    private static function policy(): ReminderPolicy
    {
        return new ReminderPolicy(14, 30, 90);
    }

    public function testDoesNotRemindBeforeThreshold(): void
    {
        // 13日と23時間59分：まだ14日たっていない
        $this->assertNull(self::policy()->decide(self::at('2026-12-01 00:00:00'), null, self::at('2026-12-14 23:59:59')));
    }

    public function testRemindsAtThreshold(): void
    {
        $this->assertSame(14, self::policy()->decide(self::at('2026-12-01 00:00:00'), null, self::at('2026-12-15 00:00:00')));
    }

    public function testDoesNotRemindAgainWithinInterval(): void
    {
        // 14日目に送ったあと、29日しかたっていない
        $this->assertNull(self::policy()->decide(self::at('2026-10-01 00:00:00'), self::at('2026-10-15 00:00:00'), self::at('2026-11-13 00:00:00')));
    }

    public function testRemindsAgainAfterInterval(): void
    {
        // 14日目に送ってから30日：44日目にもう1回
        $this->assertSame(44, self::policy()->decide(self::at('2026-10-01 00:00:00'), self::at('2026-10-15 00:00:00'), self::at('2026-11-14 00:00:00')));
    }

    public function testDoesNotRemindDormantProject(): void
    {
        // 90日以上なにもない作品は休止中なので送らない
        $this->assertNull(self::policy()->decide(self::at('2026-09-01 00:00:00'), null, self::at('2026-11-30 00:00:00')));
        $this->assertSame(89, self::policy()->decide(self::at('2026-09-01 00:00:00'), null, self::at('2026-11-29 00:00:00')));
    }

    public function testActivityAfterReminderStillWaitsForInterval(): void
    {
        // 10/15に送った。10/20に更新があり、そのあと14日なにもない（11/3）。前の通知から19日なので、まだ送らない
        $policy = self::policy();
        $this->assertNull($policy->decide(self::at('2026-10-20 00:00:00'), self::at('2026-10-15 00:00:00'), self::at('2026-11-03 00:00:00')));
        // 前の通知から30日（11/14）なら送る。最後の活動からは25日
        $this->assertSame(25, $policy->decide(self::at('2026-10-20 00:00:00'), self::at('2026-10-15 00:00:00'), self::at('2026-11-14 00:00:00')));
    }

    public function testFutureActivityIsTreatedAsZeroDays(): void
    {
        // 時計のずれで最後の活動が今より後になっても、送らない
        $this->assertNull(self::policy()->decide(self::at('2026-12-02 00:00:00'), null, self::at('2026-12-01 00:00:00')));
    }

    public function testLastActivityPicksLatestAndIgnoresNull(): void
    {
        $last = ReminderPolicy::lastActivity(
            self::at('2026-10-01 00:00:00'),
            null,
            self::at('2026-11-05 12:00:00'),
            self::at('2026-10-20 00:00:00'),
        );
        $this->assertSame('2026-11-05 12:00:00', $last->format('Y-m-d H:i:s'));
    }

    public function testLastActivityFallsBackToStart(): void
    {
        // 登録してから一度も更新がない作品は、開始が最後の活動
        $this->assertSame('2026-10-01', ReminderPolicy::lastActivity(self::at('2026-10-01 00:00:00'), null, null)->format('Y-m-d'));
        // 開始より前のコミット（ハッカソン中のもの）は、開始より新しくないので使わない
        $this->assertSame('2026-10-01', ReminderPolicy::lastActivity(self::at('2026-10-01 00:00:00'), self::at('2026-09-28 00:00:00'))->format('Y-m-d'));
    }

    public function testFromSettingsUsesDefaults(): void
    {
        $policy = ReminderPolicy::fromSettings(static fn (string $key, mixed $default) => $default);
        $this->assertSame(14, $policy->decide(self::at('2026-12-01 00:00:00'), null, self::at('2026-12-15 00:00:00')));
    }

    public function testFromSettingsReadsValues(): void
    {
        $values = ['reminder.days_since_update' => 21];
        $policy = ReminderPolicy::fromSettings(static fn (string $key, mixed $default) => $values[$key] ?? $default);
        $this->assertNull($policy->decide(self::at('2026-12-01 00:00:00'), null, self::at('2026-12-15 00:00:00')));
        $this->assertSame(21, $policy->decide(self::at('2026-12-01 00:00:00'), null, self::at('2026-12-22 00:00:00')));
    }

    public function testFromSettingsRejectsNonInteger(): void
    {
        $this->expectException(InvalidArgumentException::class);
        ReminderPolicy::fromSettings(static fn (string $key, mixed $default) => $key === 'reminder.interval_days' ? '30' : $default);
    }

    public function testRejectsDormantNotAfterThreshold(): void
    {
        $this->expectException(InvalidArgumentException::class);
        new ReminderPolicy(30, 30, 30);
    }

    public function testRejectsZeroInterval(): void
    {
        $this->expectException(InvalidArgumentException::class);
        new ReminderPolicy(14, 0, 90);
    }
}
