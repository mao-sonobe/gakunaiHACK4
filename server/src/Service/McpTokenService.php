<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\McpTokenRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/** MCP用の個人用トークン（docs/07_ai.mdの9.3）。生のトークンは発行したときに1回だけ返す */
final class McpTokenService
{
    private const PREFIX = 'fbp_mcp_';

    public function __construct(private McpTokenRepository $tokens, private Config $config, private Clock $clock)
    {
    }

    /** @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed> */
    public function issue(array $user, array $b): array
    {
        $name = trim((string)($b['name'] ?? ''));
        $nameMax = $this->config->int('limits.mcp_token_name_max');
        if ($name === '' || mb_strlen($name) > $nameMax) {
            throw HttpException::validation(['name' => "名前は1〜{$nameMax}字で書いてください（例：自分のMac）"]);
        }
        $max = $this->config->int('limits.mcp_tokens_per_user');
        if ($this->tokens->countActive((int)$user['id']) >= $max) {
            throw HttpException::validation(['name' => "トークンは{$max}個までです。使っていないものを取り消してください"]);
        }
        $token = self::PREFIX . bin2hex(random_bytes(24));
        $id = $this->tokens->create((int)$user['id'], $name, hash('sha256', $token));
        return ['id' => (string)$id, 'name' => $name, 'token' => $token];
    }

    /** @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function list(array $user): array
    {
        return array_map(static fn ($t) => [
            'id' => (string)$t['id'],
            'name' => $t['name'],
            'last_used_at' => Time::iso($t['last_used_at']),
            'revoked' => $t['revoked_at'] !== null,
            'created_at' => Time::iso($t['created_at']),
        ], $this->tokens->listFor((int)$user['id']));
    }

    /** @param array<string, mixed> $user */
    public function revoke(int $id, array $user): void
    {
        if (!$this->tokens->revoke($id, (int)$user['id'], $this->clock->now()->format('Y-m-d H:i:s.v'))) {
            throw HttpException::notFound();
        }
    }

    /** Authorization: Bearerのトークンから持ち主を探す @return array<string, mixed>|null */
    public function userFor(string $bearer): ?array
    {
        if (!str_starts_with($bearer, self::PREFIX)) {
            return null;
        }
        $user = $this->tokens->userByHash(hash('sha256', $bearer));
        if ($user !== null) {
            $this->tokens->touch((int)$user['token_id'], $this->clock->now()->format('Y-m-d H:i:s.v'));
        }
        return $user;
    }
}
