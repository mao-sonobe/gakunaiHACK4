<?php

declare(strict_types=1);

namespace Fbp\Job;

use Fbp\Repository\JobRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/** 1分ごとに呼ばれ、時間が来た処理だけを動かす（docs/02_architecture.mdの5.3） */
final class JobRunner
{
    public function __construct(private JobRepository $jobs, private Clock $clock, private Config $config)
    {
    }

    /**
     * @param callable(): string $fn 結果のひとこと
     * @param int|null $staleSec これより長く終わらない実行は、止まったものとみなす（nullならjobs.stale_sec）
     * @return string|null 動かさなかったらnull
     */
    public function run(string $name, int $intervalSec, callable $fn, ?int $staleSec = null): ?string
    {
        $now = $this->clock->now();
        $fmt = static fn (\DateTimeImmutable $d) => $d->format('Y-m-d H:i:s.v');
        $staleSec ??= $this->config->int('jobs.stale_sec');
        if (!$this->jobs->tryStart($name, $fmt($now), $fmt($now->modify("-{$intervalSec} seconds")), $fmt($now->modify("-{$staleSec} seconds")))) {
            return null;
        }
        try {
            $result = $fn();
            $this->jobs->finish($name, $fmt($this->clock->now()), null);
            return $result;
        } catch (\Throwable $e) {
            $this->jobs->finish($name, $fmt($this->clock->now()), $e->getMessage());
            throw $e;
        }
    }
}
