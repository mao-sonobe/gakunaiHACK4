<?php

declare(strict_types=1);

namespace Fbp\GitHub;

use RuntimeException;

/** file_get_contents で GitHub API を呼ぶ。トークンは任意（あると回数制限が緩くなる） */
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
            'pushed_at' => isset($body['pushed_at']) ? (string)$body['pushed_at'] : null,
        ];
    }

    public function commitDatesSince(string $owner, string $name, string $since): array
    {
        $path = '/repos/' . rawurlencode($owner) . '/' . rawurlencode($name) . '/commits?per_page=100&since=' . rawurlencode($since);
        [$status, $body] = $this->get($path);
        if ($status === 409) {
            return []; // 空のリポジトリ
        }
        if ($status !== 200 || !is_array($body)) {
            throw new RuntimeException('GitHub API ' . $status);
        }
        $dates = [];
        foreach ($body as $c) {
            $d = $c['commit']['committer']['date'] ?? null;
            if (is_string($d)) {
                $dates[] = $d;
            }
        }
        return $dates;
    }

    /** @return array{0: int, 1: mixed} */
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
            throw new RuntimeException('GitHub API に接続できません');
        }
        $status = 0;
        foreach ($http_response_header ?? [] as $h) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m) === 1) {
                $status = (int)$m[1];
            }
        }
        return [$status, json_decode($raw, true)];
    }
}
