<?php

declare(strict_types=1);

namespace Fbp\External;

/** cURLでPOSTする（docs/02_architecture.md。先生のサーバーで使える拡張だけで動かす） */
final class CurlTransport implements HttpTransport
{
    private const CONNECT_TIMEOUT_SECONDS = 10;

    public function post(string $url, array $headers, string $body, int $timeoutSeconds): array
    {
        $lines = [];
        foreach ($headers as $name => $value) {
            $lines[] = "{$name}: {$value}";
        }

        $handle = curl_init($url);
        if ($handle === false) {
            throw new TransportException('cURLを初期化できませんでした');
        }
        curl_setopt_array($handle, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $body,
            CURLOPT_HTTPHEADER => $lines,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_CONNECTTIMEOUT => self::CONNECT_TIMEOUT_SECONDS,
            CURLOPT_TIMEOUT => $timeoutSeconds,
        ]);

        $response = curl_exec($handle);
        if ($response === false) {
            // エラー文にはURLとヘッダー（APIキー）を入れない
            $message = curl_error($handle);
            curl_close($handle);
            throw new TransportException("通信に失敗しました：{$message}");
        }
        $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
        curl_close($handle);

        return ['status' => $status, 'body' => (string) $response];
    }
}
