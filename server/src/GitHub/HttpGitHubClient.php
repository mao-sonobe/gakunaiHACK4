<?php

declare(strict_types=1);

namespace Fbp\GitHub;

use RuntimeException;

/** file_get_contentsでGitHub APIを呼ぶ。トークンは任意（あると回数制限が緩くなる） */
final class HttpGitHubClient implements GitHubClient
{
    public function __construct(private ?string $token = null, private int $timeoutSec = 10)
    {
    }

    public function repo(string $owner, string $name): ?array
    {
        [$status, $body] = $this->get('/repos/' . rawurlencode($owner) . '/' . rawurlencode($name));
        if ($status === 404) {
            return null;
        }
        if ($status !== 200 || !is_array($body)) {
            throw new RuntimeException('GitHub API ' . $status);
        }
        return [
            'private' => (bool)($body['private'] ?? true),
            'default_branch' => (string)($body['default_branch'] ?? ''),
        ];
    }

    public function commits(string $owner, string $name, ?string $since): array
    {
        // 1件ずつのページにすると、最後のページ番号がそのままコミット数になる（100件を超えても1回で数えられる）
        $path = '/repos/' . rawurlencode($owner) . '/' . rawurlencode($name) . '/commits?per_page=1'
            . ($since === null ? '' : '&since=' . rawurlencode($since));
        [$status, $body, $headers] = $this->get($path);
        if ($status === 409) {
            return ['count' => 0, 'latest' => null]; // 空のリポジトリ
        }
        if ($status !== 200 || !is_array($body)) {
            throw new RuntimeException('GitHub API ' . $status);
        }
        $latest = $body[0]['commit']['committer']['date'] ?? null;
        return ['count' => self::lastPage($headers) ?? count($body), 'latest' => is_string($latest) ? $latest : null];
    }

    /** Linkヘッダーのrel="last"のページ番号。1ページしかなければnull @param list<string> $headers */
    public static function lastPage(array $headers): ?int
    {
        foreach ($headers as $h) {
            if (stripos($h, 'link:') === 0 && preg_match('/<[^>]*[?&]page=(\d+)[^>]*>;\s*rel="last"/', $h, $m) === 1) {
                return (int)$m[1];
            }
        }
        return null;
    }

    /** @return array{0: int, 1: mixed, 2: list<string>} */
    private function get(string $path): array
    {
        $headers = ['Accept: application/vnd.github+json', 'User-Agent: fbp-server', 'X-GitHub-Api-Version: 2022-11-28'];
        if ($this->token !== null && $this->token !== '') {
            $headers[] = 'Authorization: Bearer ' . $this->token;
        }
        $ctx = stream_context_create(['http' => [
            'method' => 'GET',
            'header' => implode("\r\n", $headers),
            'timeout' => $this->timeoutSec,
            'ignore_errors' => true,
        ]]);
        $raw = @file_get_contents('https://api.github.com' . $path, false, $ctx);
        if ($raw === false) {
            throw new RuntimeException('GitHub APIに接続できません');
        }
        $status = 0;
        foreach ($http_response_header ?? [] as $h) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m) === 1) {
                $status = (int)$m[1];
            }
        }
        return [$status, json_decode($raw, true), $http_response_header ?? []];
    }
}
