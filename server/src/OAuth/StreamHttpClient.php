<?php

declare(strict_types=1);

namespace Fbp\OAuth;

use RuntimeException;

final class StreamHttpClient implements HttpClient
{
    public function __construct(private int $timeoutSec = 10)
    {
    }

    public function json(string $url, array $headers = [], ?array $form = null): array
    {
        $headers += ['Accept' => 'application/json', 'User-Agent' => 'fbp-server'];
        if ($form !== null) {
            $headers['Content-Type'] = 'application/x-www-form-urlencoded';
        }
        $ctx = stream_context_create(['http' => [
            'method' => $form === null ? 'GET' : 'POST',
            'header' => implode("\r\n", array_map(static fn ($k, $v) => "{$k}: {$v}", array_keys($headers), $headers)),
            'content' => $form === null ? '' : http_build_query($form),
            'timeout' => $this->timeoutSec,
            'ignore_errors' => true,
            'follow_location' => 0,
        ]]);
        $raw = @file_get_contents($url, false, $ctx);
        $host = (string)parse_url($url, PHP_URL_HOST);
        if ($raw === false) {
            throw new RuntimeException("{$host}に接続できません");
        }
        $status = preg_match('#^HTTP/\S+\s+(\d{3})#', $http_response_header[0] ?? '', $m) === 1 ? (int)$m[1] : 0;
        $data = json_decode($raw, true);
        if ($status !== 200 || !is_array($data)) {
            // 返事にはトークンが入ることがあるので、ログには状態だけを残す
            throw new RuntimeException("{$host}の返事が{$status}でした");
        }
        return $data;
    }
}
