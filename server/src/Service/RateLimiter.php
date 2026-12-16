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

    /** 期間内に max 回に達していたら 429 */
    public function check(string $bucket, int $max, int $windowSec): void
    {
        $since = $this->clock->now()->modify("-{$windowSec} seconds")->format('Y-m-d H:i:00');
        if ($this->repo->count($bucket, $since) >= $max) {
            throw new HttpException(429, 'rate_limited', '回数の上限に達しました。しばらく待ってからお試しください', [], $windowSec);
        }
    }

    /** 1回足してから数え、max 回を超えたら 429（同時のリクエストでも上限を超えない） */
    public function consume(string $bucket, int $max, int $windowSec): void
    {
        $this->hit($bucket);
        $since = $this->clock->now()->modify("-{$windowSec} seconds")->format('Y-m-d H:i:00');
        if ($this->repo->count($bucket, $since) > $max) {
            throw new HttpException(429, 'rate_limited', '回数の上限に達しました。しばらく待ってからお試しください', [], $windowSec);
        }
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
