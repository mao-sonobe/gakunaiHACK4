<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Repository\SettingsRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * AI改善提案を頼めるかを決める（Issue #23、docs/07_ai.mdの7章と8章）
 * - 1作品1日の回数（settingsのai.daily_limit_per_project）。日の区切りは日本時間
 * - 月の費用の上限（config.phpのai.monthly_budget_usd）。使ったトークンと料金表から計算する
 */
final class AiQuota
{
    /**
     * @param array<string, array{input: float, output: float}> $pricing モデルごとの、100万トークンあたりのドル
     */
    public function __construct(
        private AiUsageReader $usage,
        private int $dailyLimit,
        private float $monthlyBudgetUsd,
        private array $pricing,
        private DateTimeZone $timezone,
        private Clock $clock,
    ) {
        if ($pricing === []) {
            throw new \InvalidArgumentException('料金表（ai.pricing）が空です');
        }
    }

    public static function fromConfig(Config $config, SettingsRepository $settings, AiUsageReader $usage, Clock $clock): self
    {
        $pricing = [];
        foreach ((array)$config->require('ai.pricing') as $model => $price) {
            $pricing[(string)$model] = ['input' => (float)$price['input'], 'output' => (float)$price['output']];
        }
        $dailyLimit = $settings->get('ai.daily_limit_per_project');
        if (!is_int($dailyLimit)) {
            throw new \RuntimeException('settingsにai.daily_limit_per_projectがありません。make seedを流してください');
        }
        return new self(
            $usage,
            $dailyLimit,
            (float)$config->require('ai.monthly_budget_usd'),
            $pricing,
            new DateTimeZone((string)$config->require('app.timezone')),
            $clock,
        );
    }

    /** 頼めないときはAiLimitReachedExceptionを投げる。月の上限を先に見る */
    public function check(int $projectId): void
    {
        $now = $this->clock->now()->setTimezone($this->timezone);

        $monthStart = $now->modify('first day of this month')->setTime(0, 0);
        $nextMonth = $monthStart->modify('+1 month');
        if ($this->spendUsd($monthStart, $nextMonth) >= $this->monthlyBudgetUsd) {
            throw new AiLimitReachedException(AiLimitReachedException::MONTHLY, $this->secondsUntil($now, $nextMonth));
        }

        $dayStart = $now->setTime(0, 0);
        $nextDay = $dayStart->modify('+1 day');
        if ($this->usage->countRequests($projectId, self::utc($dayStart), self::utc($nextDay)) >= $this->dailyLimit) {
            throw new AiLimitReachedException(AiLimitReachedException::DAILY, $this->secondsUntil($now, $nextDay));
        }
    }

    /** 今日（日本時間）あと何回頼めるか。月の上限は見ない（checkで見る） */
    public function remainingToday(int $projectId): int
    {
        $dayStart = $this->clock->now()->setTimezone($this->timezone)->setTime(0, 0);
        $used = $this->usage->countRequests($projectId, self::utc($dayStart), self::utc($dayStart->modify('+1 day')));
        return max(0, $this->dailyLimit - $used);
    }

    /** 今月（日本時間）にAIに使ったドル */
    public function monthlySpendUsd(): float
    {
        $now = $this->clock->now()->setTimezone($this->timezone);
        $monthStart = $now->modify('first day of this month')->setTime(0, 0);
        return $this->spendUsd($monthStart, $monthStart->modify('+1 month'));
    }

    /** 1回分の費用。料金表にないモデルは、表で一番高い料金で数える（使いすぎを防ぐため） */
    public function costUsd(string $model, int $inputTokens, int $outputTokens): float
    {
        $price = $this->pricing[$model] ?? $this->highestPrice();
        return ($inputTokens * $price['input'] + $outputTokens * $price['output']) / 1_000_000;
    }

    private function spendUsd(DateTimeImmutable $from, DateTimeImmutable $to): float
    {
        $total = 0.0;
        foreach ($this->usage->tokensByModel(self::utc($from), self::utc($to)) as $row) {
            $total += $this->costUsd($row['model'], $row['input_tokens'], $row['output_tokens']);
        }
        return $total;
    }

    /** @return array{input: float, output: float} */
    private function highestPrice(): array
    {
        return [
            'input' => max(array_column($this->pricing, 'input')),
            'output' => max(array_column($this->pricing, 'output')),
        ];
    }

    private function secondsUntil(DateTimeImmutable $now, DateTimeImmutable $then): int
    {
        return max(1, $then->getTimestamp() - $now->getTimestamp());
    }

    private static function utc(DateTimeImmutable $t): string
    {
        return $t->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    }
}
