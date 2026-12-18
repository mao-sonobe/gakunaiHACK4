<?php

declare(strict_types=1);

namespace Fbp\External;

/** URLの応答ヘッダーだけを読む。読めなければnull */
interface HeaderFetcher
{
    /** @return array<string, string>|null 名前は小文字。同じ名前が複数あれば「, 」でつなぐ */
    public function headers(string $url): ?array;
}
