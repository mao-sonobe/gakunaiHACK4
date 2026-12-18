<?php

declare(strict_types=1);

namespace Fbp\External;

/**
 * 作品のページ、GitHub、READMEの画像を読む（docs/04_api.mdの「サムネイル」）。
 * 学内や先生のサーバーの中を覗く道にならないよう、httpsだけ、公開されたIPアドレスだけにつなぐ。
 * リダイレクトは自分でたどり、そのたびに同じことを確かめる
 */
final class CurlImageFetcher implements ImageFetcher
{
    private const TIMEOUT_SECONDS = 5;
    private const MAX_REDIRECTS = 3;

    public function get(string $url, int $maxBytes, array $headers = []): ?array
    {
        for ($hop = 0; $hop <= self::MAX_REDIRECTS; $hop++) {
            $res = $this->once($url, $maxBytes, $headers);
            if ($res === null) {
                return null;
            }
            if ($res['status'] >= 300 && $res['status'] < 400 && $res['location'] !== '') {
                $url = self::resolve($res['location'], $url);
                if ($url === null) {
                    return null;
                }
                continue;
            }
            return ['status' => $res['status'], 'type' => $res['type'], 'body' => $res['body'], 'url' => $url];
        }
        return null;
    }

    /** 相対URLを、元のURLをもとに絶対URLにする。httpsにならなければnull */
    public static function resolve(string $ref, string $base): ?string
    {
        $ref = trim(html_entity_decode($ref, ENT_QUOTES | ENT_HTML5));
        if ($ref === '' || str_starts_with($ref, 'data:')) {
            return null;
        }
        if (str_starts_with($ref, '//')) {
            $ref = 'https:' . $ref;
        }
        if (preg_match('#^[a-z][a-z0-9+.-]*:#i', $ref) === 1) {
            return str_starts_with(strtolower($ref), 'https://') ? $ref : null;
        }
        $b = parse_url($base);
        if (!is_array($b) || ($b['scheme'] ?? '') !== 'https' || !isset($b['host'])) {
            return null;
        }
        $origin = 'https://' . $b['host'] . (isset($b['port']) ? ':' . $b['port'] : '');
        if (str_starts_with($ref, '/')) {
            return $origin . $ref;
        }
        $dir = preg_replace('#/[^/]*$#', '/', $b['path'] ?? '/') ?? '/';
        $path = $dir . $ref;
        // ./ と ../ をたたむ
        $out = [];
        foreach (explode('/', $path) as $seg) {
            if ($seg === '..') {
                array_pop($out);
            } elseif ($seg !== '.') {
                $out[] = $seg;
            }
        }
        $joined = implode('/', $out);
        return $origin . (str_starts_with($joined, '/') ? '' : '/') . $joined;
    }

    /**
     * @param list<string> $headers
     * @return array{status: int, type: string, body: string, location: string}|null
     */
    private function once(string $url, int $maxBytes, array $headers): ?array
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
        $body = '';
        $tooBig = false;
        $out = ['content-type' => '', 'location' => ''];
        curl_setopt_array($handle, [
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => self::TIMEOUT_SECONDS,
            CURLOPT_TIMEOUT => self::TIMEOUT_SECONDS,
            CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            // 調べたIPアドレスにだけつなぐ（調べたあとに名前の向き先を変えられないように）
            CURLOPT_RESOLVE => ["{$host}:{$port}:{$ip}"],
            CURLOPT_USERAGENT => 'gakunai-feedback-thumbnail',
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_ENCODING => '',
            CURLOPT_HEADERFUNCTION => static function ($h, string $line) use (&$out): int {
                $pos = strpos($line, ':');
                if ($pos !== false) {
                    $name = strtolower(trim(substr($line, 0, $pos)));
                    if (isset($out[$name])) {
                        $out[$name] = trim(substr($line, $pos + 1));
                    }
                }
                return strlen($line);
            },
            // 上限を超えたら、そこで読むのをやめる
            CURLOPT_WRITEFUNCTION => static function ($h, string $chunk) use (&$body, &$tooBig, $maxBytes): int {
                if (strlen($body) + strlen($chunk) > $maxBytes) {
                    $tooBig = true;
                    return 0;
                }
                $body .= $chunk;
                return strlen($chunk);
            },
        ]);
        $ok = curl_exec($handle);
        $status = (int)curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
        curl_close($handle);
        if ($ok === false || $tooBig) {
            return null;
        }
        return ['status' => $status, 'type' => strtolower($out['content-type']), 'body' => $body, 'location' => $out['location']];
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
