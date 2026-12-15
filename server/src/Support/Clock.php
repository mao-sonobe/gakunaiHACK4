<?php

declare(strict_types=1);

namespace Fbp\Support;

use DateTimeImmutable;
use DateTimeZone;

/** 時刻はここを通して取る。テストでは固定できる（docs/11_dev_guide.md の3.1） */
class Clock
{
    public function __construct(private ?DateTimeImmutable $fixed = null)
    {
    }

    public function now(): DateTimeImmutable
    {
        return $this->fixed ?? new DateTimeImmutable('now', new DateTimeZone('UTC'));
    }
}
