<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\Suggestion;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Service\Suggestion\AiLimitReachedException;
use Fbp\Service\Suggestion\AiQuota;
use Fbp\Service\Suggestion\AiUsageReader;
use Fbp\Support\Clock;
use PHPUnit\Framework\TestCase;

final class AiQuotaTest extends TestCase
{
    private const PRICING = [
        'claude-sonnet-5-5' => ['input' => 2.00, 'output' => 10.00],
        'cheap' => ['input' => 0.10, 'output' => 0.50],
    ];

    /** @param list<array{model: string, input_tokens: int, output_tokens: int}> $tokens */
    private function usage(int $requests = 0, array $tokens = []): FakeAiUsage
    {
        return new FakeAiUsage($requests, $tokens);
    }

    /** $nowUtcはUTCの時刻 */
    private function quota(FakeAiUsage $usage, string $nowUtc, int $daily = 3, float $budget = 20.0): AiQuota
    {
        $clock = new Clock(new DateTimeImmutable($nowUtc, new DateTimeZone('UTC')));
        return new AiQuota($usage, $daily, $budget, self::PRICING, new DateTimeZone('Asia/Tokyo'), $clock);
    }

    public function test上限に届いていなければ頼める(): void
    {
        $usage = $this->usage(2);
        $this->quota($usage, '2026-12-16 03:00:00')->check(12);
        self::assertSame(12, $usage->lastProjectId);
    }

    public function test今日あと何回頼めるかを返す(): void
    {
        $this->assertSame(2, $this->quota($this->usage(1), '2026-12-16T03:00:00Z')->remainingToday(1));
        $this->assertSame(0, $this->quota($this->usage(5), '2026-12-16T03:00:00Z')->remainingToday(1));
    }

    public function test1日の回数を使い切ると翌日の0時まで待つ(): void
    {
        // UTC 03:00 は日本時間 12:00。次の日本時間0時（UTC 15:00）まで12時間
        try {
            $this->quota($this->usage(3), '2026-12-16 03:00:00')->check(12);
            self::fail('例外が出ませんでした');
        } catch (AiLimitReachedException $e) {
            self::assertSame(AiLimitReachedException::DAILY, $e->kind);
            self::assertSame(12 * 3600, $e->retryAfterSeconds);
        }
    }

    public function test日の区切りは日本時間(): void
    {
        // UTC 12/16 16:00 は日本時間 12/17 01:00。数える範囲は日本時間12/17の0時から
        $usage = $this->usage();
        $this->quota($usage, '2026-12-16 16:00:00')->check(1);
        self::assertSame(['2026-12-16 15:00:00', '2026-12-17 15:00:00'], $usage->lastRequestRange);
    }

    public function test月の費用を使い切ると来月の1日まで待つ(): void
    {
        // 入力500万トークン×2ドル＋出力100万トークン×10ドル＝20ドル
        $usage = $this->usage(0, [['model' => 'claude-sonnet-5-5', 'input_tokens' => 5_000_000, 'output_tokens' => 1_000_000]]);
        try {
            $this->quota($usage, '2026-12-31 14:00:00')->check(12);
            self::fail('例外が出ませんでした');
        } catch (AiLimitReachedException $e) {
            self::assertSame(AiLimitReachedException::MONTHLY, $e->kind);
            // 日本時間 12/31 23:00 から 1/1 0:00 まで1時間
            self::assertSame(3600, $e->retryAfterSeconds);
        }
        // 日本時間の12月は、UTCでは11/30 15:00から12/31 15:00まで
        self::assertSame(['2026-11-30 15:00:00', '2026-12-31 15:00:00'], $usage->lastTokenRange);
    }

    public function test月の上限は回数より先に見る(): void
    {
        $usage = $this->usage(3, [['model' => 'claude-sonnet-5-5', 'input_tokens' => 10_000_000, 'output_tokens' => 0]]);
        $this->expectExceptionObject(new AiLimitReachedException(AiLimitReachedException::MONTHLY, 1));
        $this->quota($usage, '2026-12-16 03:00:00')->check(12);
    }

    public function test費用はモデルごとの料金で計算する(): void
    {
        $usage = $this->usage(0, [
            ['model' => 'claude-sonnet-5-5', 'input_tokens' => 80_000, 'output_tokens' => 4_000],
            ['model' => 'cheap', 'input_tokens' => 1_000_000, 'output_tokens' => 0],
        ]);
        // 0.16 + 0.04 + 0.10
        self::assertEqualsWithDelta(0.30, $this->quota($usage, '2026-12-16 03:00:00')->monthlySpendUsd(), 1e-9);
    }

    public function test料金表にないモデルは一番高い料金で数える(): void
    {
        $quota = $this->quota($this->usage(), '2026-12-16 03:00:00');
        self::assertEqualsWithDelta(12.0, $quota->costUsd('unknown-model', 1_000_000, 1_000_000), 1e-9);
    }
}

final class FakeAiUsage implements AiUsageReader
{
    public ?int $lastProjectId = null;
    /** @var list<string>|null */
    public ?array $lastRequestRange = null;
    /** @var list<string>|null */
    public ?array $lastTokenRange = null;

    /** @param list<array{model: string, input_tokens: int, output_tokens: int}> $tokens */
    public function __construct(private int $requests, private array $tokens)
    {
    }

    public function countRequests(int $projectId, string $since, string $until): int
    {
        $this->lastProjectId = $projectId;
        $this->lastRequestRange = [$since, $until];
        return $this->requests;
    }

    public function tokensByModel(string $since, string $until): array
    {
        $this->lastTokenRange = [$since, $until];
        return $this->tokens;
    }
}
