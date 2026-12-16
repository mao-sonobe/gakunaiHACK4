<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\RateLimitRepository;
use Fbp\Support\Clock;

final class RateLimiter
{
    public function __construct(private RateLimitRepository $repo, private Clock $clock)
    {
    }

    /** 1回足してから数え、max回を超えたら429（同時のリクエストでも上限を超えない） */
    public function consume(string $bucket, int $max, int $windowSec): void
    {
        $this->hit($bucket);
        $now = $this->clock->now();
        $windows = $this->repo->windows($bucket, $now->modify("-{$windowSec} seconds")->format('Y-m-d H:i:00'));
        $total = array_sum($windows);
        if ($total <= $max) {
            return;
        }
        // 古い枠から期間の外に出ていき、次の1回が通るようになるまでの秒数
        $retryAfter = $windowSec;
        foreach ($windows as $start => $count) {
            $total -= $count;
            if ($total < $max) {
                $leavesAt = (new \DateTimeImmutable($start, new \DateTimeZone('UTC')))->getTimestamp() + 60 + $windowSec;
                $retryAfter = max(1, $leavesAt - $now->getTimestamp());
                break;
            }
        }
        throw new HttpException(429, 'rate_limited', '回数の上限に達しました。しばらく待ってからお試しください', [], $retryAfter);
    }

    public function hit(string $bucket): void
    {
        $this->repo->hit($bucket, $this->clock->now()->format('Y-m-d H:i:00'));
    }

    public function reset(string $bucket): void
    {
        $this->repo->reset($bucket);
    }
}
