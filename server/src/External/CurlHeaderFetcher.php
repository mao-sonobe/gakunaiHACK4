<?php

declare(strict_types=1);

namespace Fbp\External;

/**
 * 作品のURLのヘッダーを読む（枠に出せるかを調べるため。docs/06_widget.mdの1.1）。
 * 学内や先生のサーバーの中を覗く道にならないよう、httpsだけ、公開されたIPアドレスだけにつなぎ、リダイレクトは追わない
 */
final class CurlHeaderFetcher implements HeaderFetcher
{
    private const TIMEOUT_SECONDS = 3;

    public function headers(string $url): ?array
    {
        $parts = parse_url($url);
        if (!is_array($parts) || ($parts['scheme'] ?? '') !== 'https' || !isset($parts['host'])) {
            return null;
        }
        $host = $parts['host'];
        $port = (int)($parts['port'] ?? 443);
        $ip = self::publicIp($host);
        if ($ip === null) {
            return null;
        }
        $handle = curl_init($url);
        if ($handle === false) {
            return null;
        }
        $out = [];
        curl_setopt_array($handle, [
            CURLOPT_NOBODY => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => self::TIMEOUT_SECONDS,
            CURLOPT_TIMEOUT => self::TIMEOUT_SECONDS,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            // 調べたIPアドレスにだけつなぐ（調べたあとに名前の向き先を変えられないように）
            CURLOPT_RESOLVE => ["{$host}:{$port}:{$ip}"],
            CURLOPT_USERAGENT => 'gakunai-feedback-frame-check',
            CURLOPT_HEADERFUNCTION => static function ($h, string $line) use (&$out): int {
                $pos = strpos($line, ':');
                if ($pos !== false) {
                    $name = strtolower(trim(substr($line, 0, $pos)));
                    $value = trim(substr($line, $pos + 1));
                    $out[$name] = isset($out[$name]) ? $out[$name] . ', ' . $value : $value;
                }
                return strlen($line);
            },
        ]);
        $ok = curl_exec($handle);
        curl_close($handle);
        return $ok === false ? null : $out;
    }

    private static function publicIp(string $host): ?string
    {
        $ips = filter_var($host, FILTER_VALIDATE_IP) ? [$host] : (gethostbynamel($host) ?: []);
        foreach ($ips as $ip) {
            if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
                return null;
            }
        }
        return $ips[0] ?? null;
    }
}
