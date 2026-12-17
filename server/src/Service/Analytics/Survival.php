<?php

declare(strict_types=1);

namespace Fbp\Service\Analytics;

use DateTimeImmutable;
use DateTimeZone;
use InvalidArgumentException;

/**
 * 作品の継続度の生存分析の簡易版（docs/10_analytics.md の3.4）。運営ダッシュボード（S-17）に出す。
 *
 * 止まったかどうかの定義は、分析用の analysis/fbp_analysis/survival.py と同じにする（3.1）。
 * 定義を変えるときは、両方を直し、両方のテストを同じ例で通すこと。DBには触らない。
 */
final class Survival
{
    /**
     * 続いた日数と、止まったかどうか。
     *
     * - 開始の日も活動した日として数える
     * - 開始より前の活動と、分析する日より後の活動は見ない
     * - 活動と活動のあいだが $inactiveDays 以上あいたら、その前の活動の日に止まったとする（あとで再開しても最初に止まった日）
     * - 分析する日の時点で、最後の活動から $inactiveDays たっていなければ打ち切り
     *
     * @param list<string> $activityDates 'Y-m-d'
     * @return array{duration_days: int, stopped: bool}
     */
    public static function outcome(string $startedOn, array $activityDates, string $asOf, int $inactiveDays): array
    {
        if ($inactiveDays < 1) {
            throw new InvalidArgumentException('止まったとみなす日数は1以上にしてください');
        }
        $start = self::day($startedOn);
        $end = self::day($asOf);
        if ($end < $start) {
            throw new InvalidArgumentException('分析する日が開始の日より前です');
        }
        $days = [$start => true];
        foreach ($activityDates as $d) {
            $n = self::day($d);
            if ($n >= $start && $n <= $end) {
                $days[$n] = true;
            }
        }
        $days = array_keys($days);
        sort($days);
        for ($i = 1, $c = count($days); $i < $c; $i++) {
            if ($days[$i] - $days[$i - 1] >= $inactiveDays) {
                return ['duration_days' => $days[$i - 1] - $start, 'stopped' => true];
            }
        }
        $last = $days[count($days) - 1];
        if ($end - $last >= $inactiveDays) {
            return ['duration_days' => $last - $start, 'stopped' => true];
        }
        return ['duration_days' => $end - $start, 'stopped' => false];
    }

    /**
     * カプラン・マイヤー法の生存曲線。止まった作品がある日ごとに、その日の直後に続いている割合を返す。
     * 1日目の前（0日目の手前）は1.0から始まる。同じ日の打ち切りは、その日の止まった作品より後に数える（lifelinesと同じ）
     *
     * @param list<array{duration_days: int, stopped: bool}> $outcomes
     * @return list<array{day: int, at_risk: int, stopped: int, survival: float}>
     */
    public static function kaplanMeier(array $outcomes): array
    {
        $byDay = [];
        foreach ($outcomes as $o) {
            $d = $o['duration_days'];
            $byDay[$d] ??= ['stopped' => 0, 'censored' => 0];
            $byDay[$d][$o['stopped'] ? 'stopped' : 'censored']++;
        }
        ksort($byDay);
        $atRisk = count($outcomes);
        $survival = 1.0;
        $steps = [];
        foreach ($byDay as $day => $n) {
            if ($n['stopped'] > 0) {
                $survival *= 1 - $n['stopped'] / $atRisk;
                $steps[] = ['day' => (int)$day, 'at_risk' => $atRisk, 'stopped' => $n['stopped'], 'survival' => $survival];
            }
            $atRisk -= $n['stopped'] + $n['censored'];
        }
        return $steps;
    }

    /**
     * $day 日目まで続いている作品の割合（生存曲線の値）
     * @param list<array{day: int, at_risk: int, stopped: int, survival: float}> $steps kaplanMeier() の戻り値
     */
    public static function survivalAt(array $steps, int $day): float
    {
        $s = 1.0;
        foreach ($steps as $step) {
            if ($step['day'] > $day) {
                break;
            }
            $s = $step['survival'];
        }
        return $s;
    }

    /** 'Y-m-d' を、日数の通し番号にする（差を取るだけなので起点はどこでもよい） */
    private static function day(string $ymd): int
    {
        $d = DateTimeImmutable::createFromFormat('!Y-m-d', $ymd, new DateTimeZone('UTC'));
        if ($d === false || $d->format('Y-m-d') !== $ymd) {
            throw new InvalidArgumentException("日付の形が違います: {$ymd}");
        }
        return intdiv($d->getTimestamp(), 86400);
    }
}
