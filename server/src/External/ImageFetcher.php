<?php

declare(strict_types=1);

namespace Fbp\External;

/** 外のURLを読む（作品のサムネイルを探すため）。読めなければnull */
interface ImageFetcher
{
    /**
     * @param list<string> $headers 足すリクエストヘッダー
     * @return array{status: int, type: string, body: string, url: string}|null urlはリダイレクトをたどった先
     */
    public function get(string $url, int $maxBytes, array $headers = []): ?array;
}
