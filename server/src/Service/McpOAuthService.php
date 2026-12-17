<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\McpGrantRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * MCPをブラウザのログインでつなぐためのOAuth 2.1（docs/07_ai.mdの9.6）。
 * つなぐ側は秘密を持たないアプリ（public client）だけ。PKCE（S256）を必ず使う
 */
final class McpOAuthService
{
    private const ACCESS = 'fbp_oat_';
    private const REFRESH = 'fbp_ort_';

    public function __construct(private McpGrantRepository $grants, private RateLimiter $limiter, private Config $config, private Clock $clock)
    {
    }

    public function resource(): string
    {
        return $this->url('/api/mcp');
    }

    public function resourceMetadataUrl(): string
    {
        return $this->url('/.well-known/oauth-protected-resource');
    }

    /** @return array<string, mixed> */
    public function resourceMetadata(): array
    {
        return [
            'resource' => $this->resource(),
            'resource_name' => '学内フィードバックプラットフォーム',
            'authorization_servers' => [$this->url('')],
            'bearer_methods_supported' => ['header'],
            'scopes_supported' => ['mcp'],
        ];
    }

    /** @return array<string, mixed> */
    public function serverMetadata(): array
    {
        return [
            'issuer' => $this->url(''),
            'authorization_endpoint' => $this->url('/connect'),
            'token_endpoint' => $this->url('/api/oauth/token'),
            'registration_endpoint' => $this->url('/api/oauth/register'),
            'scopes_supported' => ['mcp'],
            'response_types_supported' => ['code'],
            'response_modes_supported' => ['query'],
            'grant_types_supported' => ['authorization_code', 'refresh_token'],
            'token_endpoint_auth_methods_supported' => ['none'],
            'code_challenge_methods_supported' => ['S256'],
            'authorization_response_iss_parameter_supported' => true,
        ];
    }

    /** つなぐ側のアプリの登録（RFC 7591） @param array<string, mixed> $b @return array<string, mixed> */
    public function register(array $b): array
    {
        $this->limiter->consume('oauth:register', $this->config->int('limits.oauth_register_per_hour'), 3600);
        $uris = $b['redirect_uris'] ?? null;
        if (!is_array($uris) || !array_is_list($uris) || $uris === [] || count($uris) > 10) {
            throw new McpOAuthException('invalid_redirect_uri', 'redirect_uris must have 1 to 10 items');
        }
        foreach ($uris as $uri) {
            if (!is_string($uri) || !self::allowedRedirect($uri)) {
                throw new McpOAuthException('invalid_redirect_uri', 'redirect_uris must be https, or http on localhost');
            }
        }
        $name = is_string($b['client_name'] ?? null) ? mb_substr(trim((string)preg_replace('/[\p{C}]+/u', ' ', $b['client_name'])), 0, 100) : '';
        $name = $name === '' ? '名前のないアプリ' : $name;
        $now = $this->clock->now();
        $this->grants->deleteUnusedClients($now->modify('-' . $this->config->int('limits.oauth_unused_client_days') . ' days')->format('Y-m-d H:i:s.v'));
        $id = bin2hex(random_bytes(16));
        $this->grants->createClient($id, $name, $uris, $now->format('Y-m-d H:i:s.v'));
        return [
            'client_id' => $id,
            'client_id_issued_at' => $now->getTimestamp(),
            'client_name' => $name,
            'redirect_uris' => $uris,
            'grant_types' => ['authorization_code', 'refresh_token'],
            'response_types' => ['code'],
            'token_endpoint_auth_method' => 'none',
        ];
    }

    /** 許可の画面に出す内容。つなぐ側や戻り先がおかしいときは、戻さずにここで止める @param array<string, mixed> $q @return array<string, mixed> */
    public function describe(array $q): array
    {
        [$client, $redirect] = $this->checkRequest($q);
        $host = (string)parse_url($redirect, PHP_URL_HOST);
        return ['client_name' => $client['name'], 'redirect_host' => $host, 'local' => self::isLoopback($host)];
    }

    /** 許可する、または断る。つなぐ側に戻るURLを返す @param array<string, mixed> $user @param array<string, mixed> $q */
    public function decide(array $user, array $q, bool $allow): string
    {
        [$client, $redirect] = $this->checkRequest($q);
        $back = ['state' => is_string($q['state'] ?? null) && $q['state'] !== '' ? $q['state'] : null, 'iss' => $this->url('')];
        if (!$allow) {
            return self::append($redirect, ['error' => 'access_denied'] + $back);
        }
        $code = bin2hex(random_bytes(32));
        $now = $this->clock->now();
        $this->grants->create((int)$user['id'], $client['id'], hash('sha256', $code), (string)$q['code_challenge'], $redirect,
            $this->after('limits.oauth_code_ttl_sec'), $now->format('Y-m-d H:i:s.v'));
        return self::append($redirect, ['code' => $code] + $back);
    }

    /** @param array<string, mixed> $f @return array<string, mixed> */
    public function token(array $f): array
    {
        $f = array_filter($f, 'is_string');
        if (($f['resource'] ?? '') !== '' && rtrim($f['resource'], '/') !== $this->resource()) {
            throw new McpOAuthException('invalid_target', 'Unknown resource');
        }
        return match ($f['grant_type'] ?? '') {
            'authorization_code' => $this->exchange($f),
            'refresh_token' => $this->refresh($f),
            default => throw new McpOAuthException('unsupported_grant_type', 'Use authorization_code or refresh_token'),
        };
    }

    /** Authorization: Bearerのトークンから持ち主を探す @return array<string, mixed>|null */
    public function userFor(string $bearer): ?array
    {
        if (!str_starts_with($bearer, self::ACCESS)) {
            return null;
        }
        $now = $this->now();
        $user = $this->grants->userByAccess(hash('sha256', $bearer), $now);
        if ($user !== null) {
            $this->grants->touch((int)$user['grant_id'], $now);
        }
        return $user;
    }

    /** @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function connections(array $user): array
    {
        return array_map(static fn ($g) => [
            'id' => (string)$g['id'],
            'name' => $g['name'],
            'host' => (string)parse_url($g['redirect_uri'], PHP_URL_HOST),
            'last_used_at' => Time::iso($g['last_used_at']),
            'created_at' => Time::iso($g['created_at']),
        ], $this->grants->activeFor((int)$user['id'], $this->now()));
    }

    /** @param array<string, mixed> $user */
    public function disconnect(int $id, array $user): void
    {
        if (!$this->grants->revokeFor($id, (int)$user['id'], $this->now())) {
            throw HttpException::notFound();
        }
    }

    /** @param array<string, string> $f @return array<string, mixed> */
    private function exchange(array $f): array
    {
        $invalid = new McpOAuthException('invalid_grant', 'The code is invalid or expired');
        $g = $this->grants->byCode(hash('sha256', $f['code'] ?? '')) ?? throw $invalid;
        if ($g['client_id'] !== ($f['client_id'] ?? '')) {
            throw $invalid;
        }
        if ($g['code_used_at'] !== null) {
            // 同じcodeが2回来たら、盗まれたかもしれないので、つながりごと切る
            $this->grants->revoke((int)$g['id'], $this->now());
            throw $invalid;
        }
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $f['code_verifier'] ?? '', true)), '+/', '-_'), '=');
        if ($g['code_expires_at'] <= $this->now() || $g['redirect_uri'] !== ($f['redirect_uri'] ?? '') || !hash_equals($g['code_challenge'], $challenge)) {
            throw $invalid;
        }
        if (!$this->grants->useCode((int)$g['id'], $this->now())) {
            throw $invalid;
        }
        return $this->issue((int)$g['id'], null) ?? throw $invalid;
    }

    /** @param array<string, string> $f @return array<string, mixed> */
    private function refresh(array $f): array
    {
        $invalid = new McpOAuthException('invalid_grant', 'The refresh token is invalid or expired');
        $hash = hash('sha256', $f['refresh_token'] ?? '');
        $g = $this->grants->byRefresh($hash) ?? throw $invalid;
        if ($g['client_id'] !== ($f['client_id'] ?? '') || $g['revoked_at'] !== null) {
            throw $invalid;
        }
        if ($g['refresh_hash'] !== $hash) {
            // 使い終わったトークンがまた来た。直後なら同時の更新、あとからなら盗まれたとみて、つながりごと切る
            $grace = $this->clock->now()->modify('-' . $this->config->int('limits.oauth_refresh_grace_sec') . ' seconds')->format('Y-m-d H:i:s.v');
            if ($g['refreshed_at'] < $grace) {
                $this->grants->revoke((int)$g['id'], $this->now());
            }
            throw $invalid;
        }
        if ($g['refresh_expires_at'] <= $this->now()) {
            throw $invalid;
        }
        return $this->issue((int)$g['id'], $hash) ?? throw $invalid;
    }

    /** @return array<string, mixed>|null */
    private function issue(int $grantId, ?string $oldRefreshHash): ?array
    {
        $access = self::ACCESS . bin2hex(random_bytes(32));
        $refresh = self::REFRESH . bin2hex(random_bytes(32));
        $ok = $this->grants->rotate($grantId, $oldRefreshHash, hash('sha256', $access), $this->after('limits.oauth_access_ttl_sec'),
            hash('sha256', $refresh), $this->after('limits.oauth_refresh_ttl_sec'), $this->now());
        return $ok ? [
            'access_token' => $access,
            'token_type' => 'Bearer',
            'expires_in' => $this->config->int('limits.oauth_access_ttl_sec'),
            'refresh_token' => $refresh,
            'scope' => 'mcp',
        ] : null;
    }

    /** @param array<string, mixed> $q @return array{0: array{id: string, name: string, redirect_uris: list<string>}, 1: string} */
    private function checkRequest(array $q): array
    {
        $bad = static fn (string $why): HttpException => HttpException::badRequest("つなぐアプリからの情報が正しくありません（{$why}）。アプリからもう一度やり直してください");
        $client = $this->grants->client(is_string($q['client_id'] ?? null) ? $q['client_id'] : '') ?? throw $bad('client_id');
        $redirect = is_string($q['redirect_uri'] ?? null) ? $q['redirect_uri'] : '';
        if (strlen($redirect) > 500 || !self::matches($redirect, $client['redirect_uris'])) {
            throw $bad('redirect_uri');
        }
        if (($q['response_type'] ?? '') !== 'code') {
            throw $bad('response_type');
        }
        $challenge = $q['code_challenge'] ?? '';
        if (($q['code_challenge_method'] ?? '') !== 'S256' || !is_string($challenge) || preg_match('/^[A-Za-z0-9_-]{43}$/', $challenge) !== 1) {
            throw $bad('code_challenge');
        }
        $resource = $q['resource'] ?? '';
        if ($resource !== '' && (!is_string($resource) || rtrim($resource, '/') !== $this->resource())) {
            throw $bad('resource');
        }
        return [$client, $redirect];
    }

    /** 自分のパソコンの中（loopback）なら、ポートだけは登録と違ってよい（RFC 8252の7.3） @param list<string> $registered */
    private static function matches(string $uri, array $registered): bool
    {
        if (in_array($uri, $registered, true)) {
            return true;
        }
        if (!self::allowedRedirect($uri) || !self::isLoopback((string)parse_url($uri, PHP_URL_HOST))) {
            return false;
        }
        $noPort = static fn (string $u): array => array_diff_key((array)parse_url($u), ['port' => 0]);
        foreach ($registered as $r) {
            if ($noPort($uri) === $noPort($r)) {
                return true;
            }
        }
        return false;
    }

    private static function allowedRedirect(string $uri): bool
    {
        $p = parse_url($uri);
        if ($p === false || preg_match('/[\x00-\x20\x7f\\\\]/', $uri) === 1 || isset($p['fragment']) || isset($p['user']) || ($p['host'] ?? '') === '' || strlen($uri) > 500) {
            return false;
        }
        return $p['scheme'] === 'https' || ($p['scheme'] === 'http' && self::isLoopback($p['host']));
    }

    private static function isLoopback(string $host): bool
    {
        return in_array($host, ['localhost', '127.0.0.1', '[::1]'], true);
    }

    /** @param array<string, string|null> $params */
    private static function append(string $uri, array $params): string
    {
        return $uri . (str_contains($uri, '?') ? '&' : '?') . http_build_query($params);
    }

    private function url(string $path): string
    {
        return rtrim((string)$this->config->require('app.url'), '/') . $path;
    }

    private function now(): string
    {
        return $this->clock->now()->format('Y-m-d H:i:s.v');
    }

    private function after(string $ttlKey): string
    {
        return $this->clock->now()->modify('+' . $this->config->int($ttlKey) . ' seconds')->format('Y-m-d H:i:s.v');
    }
}
