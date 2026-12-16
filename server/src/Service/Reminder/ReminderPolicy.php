<?php

declare(strict_types=1);

namespace Fbp\Service\Reminder;

use DateTimeImmutable;
use DateTimeInterface;
use InvalidArgumentException;

/**
 * 止まりそうな作品への通知（project.reminder）を、いま送るかどうか（docs/08_business_rules.md の4.1）。
 *
 * - 最後の活動から days_since_update 日以上なにもなければ送る
 * - 同じ作品へは interval_days 日に1回まで
 * - 最後の活動から dormant_days 日以上たった作品（休止中）には送らない
 *
 * DBには触らない。対象の作品（削除済み、運営の作品を除く）と日時は、集める側で用意して渡す。
 */
final class ReminderPolicy
{
    /** settings のキーと初期値（docs/03_database.md の3.19） */
    public const SETTINGS = [
        'reminder.days_since_update' => 14,
        'reminder.interval_days' => 30,
        'project.dormant_days' => 90,
    ];

    private const SECONDS_PER_DAY = 86400;

    public function __construct(
        private int $daysSinceUpdate,
        private int $intervalDays,
        private int $dormantDays,
    ) {
        if ($daysSinceUpdate < 1 || $intervalDays < 1) {
            throw new InvalidArgumentException('通知までの日数と、通知の間隔は1日以上にしてください');
        }
        if ($dormantDays <= $daysSinceUpdate) {
            throw new InvalidArgumentException('休止中とみなす日数は、通知までの日数より大きくしてください');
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
     * 最後の活動の日時。コミット、更新ログ、開始（登録日、ハッカソン作品はハッカソンの最終日）のうち一番新しいもの。
     * 開始を入れるのは、登録してから一度も更新がない作品も通知の対象にするため（docs/10_analytics.md の3.1と同じ）
     */
    public static function lastActivity(DateTimeInterface $startedAt, ?DateTimeInterface ...$activities): DateTimeImmutable
    {
        $latest = DateTimeImmutable::createFromInterface($startedAt);
        foreach ($activities as $at) {
            if ($at !== null && $at > $latest) {
                $latest = DateTimeImmutable::createFromInterface($at);
            }
        }
        return $latest;
    }

    /**
     * いま通知を送るなら、最後の活動からの日数を返す。送らないなら null
     * @param DateTimeInterface|null $lastRemindedAt この作品に最後に通知を送った日時（送ったことがなければ null）
     */
    public function decide(DateTimeInterface $lastActivityAt, ?DateTimeInterface $lastRemindedAt, DateTimeInterface $now): ?int
    {
        $silentDays = self::fullDays($lastActivityAt, $now);
        if ($silentDays < $this->daysSinceUpdate || $silentDays >= $this->dormantDays) {
            return null;
        }
        if ($lastRemindedAt !== null && self::fullDays($lastRemindedAt, $now) < $this->intervalDays) {
            return null;
        }
        return $silentDays;
    }

    /** $from から $to までに過ぎた日数（24時間ごとに1日、端数は切り捨て） */
    private static function fullDays(DateTimeInterface $from, DateTimeInterface $to): int
    {
        $seconds = $to->getTimestamp() - $from->getTimestamp();
        return $seconds < 0 ? 0 : intdiv($seconds, self::SECONDS_PER_DAY);
    }
}
