<?php

declare(strict_types=1);

namespace Fbp\Service;

/** DBの日時（UTC、'Y-m-d H:i:s.v'）を API の形（ISO 8601、Z付き）にする（docs/04_api.md の1章） */
final class Time
{
    public static function iso(?string $db): ?string
    {
        if ($db === null || $db === '') {
            return null;
        }
        $d = new \DateTimeImmutable($db, new \DateTimeZone('UTC'));
        return $d->format('Y-m-d\TH:i:s.v\Z');
    }
}
