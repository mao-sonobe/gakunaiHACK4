<?php

declare(strict_types=1);

namespace Fbp\Job;

use Fbp\Repository\JobRepository;
use Fbp\Support\Clock;

/** 1分ごとに呼ばれ、時間が来た処理だけを動かす（docs/02_architecture.md の5.3） */
final class JobRunner
{
    public function __construct(private JobRepository $jobs, private Clock $clock)
    {
    }

    /** @param callable(): string $fn 結果のひとこと @return string|null 動かさなかったら null */
    public function run(string $name, int $intervalSec, callable $fn): ?string
    {
        $now = $this->clock->now();
        $fmt = static fn (\DateTimeImmutable $d) => $d->format('Y-m-d H:i:s.v');
        // 30分以上終わらない実行は、止まったものとみなして次を始める
        if (!$this->jobs->tryStart($name, $fmt($now), $fmt($now->modify("-{$intervalSec} seconds")), $fmt($now->modify('-30 minutes')))) {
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
