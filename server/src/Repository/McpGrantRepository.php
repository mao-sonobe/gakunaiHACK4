<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** MCPのOAuthの、つなぐ側のアプリ（oauth_clients）と、つながり（mcp_grants） */
final class McpGrantRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @param list<string> $redirectUris */
    public function createClient(string $id, string $name, array $redirectUris, string $at): void
    {
        $this->pdo->prepare('INSERT INTO oauth_clients (id, name, redirect_uris, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$id, $name, json_encode($redirectUris, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES), $at]);
    }

    /** 一度も許可されないまま古くなった登録を消す */
    public function deleteUnusedClients(string $before): void
    {
        $this->pdo->prepare('DELETE FROM oauth_clients WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM mcp_grants g WHERE g.client_id = oauth_clients.id)')->execute([$before]);
    }

    /** @return array{id: string, name: string, redirect_uris: list<string>}|null */
    public function client(string $id): ?array
    {
        $st = $this->pdo->prepare('SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?');
        $st->execute([$id]);
        $c = $st->fetch();
        return $c === false ? null : ['id' => $c['id'], 'name' => $c['name'], 'redirect_uris' => json_decode($c['redirect_uris'], true)];
    }

    public function create(int $userId, string $clientId, string $codeHash, string $challenge, string $redirectUri, string $expiresAt, string $at): void
    {
        $this->pdo->prepare('INSERT INTO mcp_grants (user_id, client_id, code_hash, code_challenge, redirect_uri, code_expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$userId, $clientId, $codeHash, $challenge, $redirectUri, $expiresAt, $at]);
    }

    /** @return array<string, mixed>|null */
    public function byCode(string $hash): ?array
    {
        return $this->one('SELECT * FROM mcp_grants WHERE code_hash = ?', [$hash]);
    }

    /** 今のものか、1つ前のリフレッシュトークンで探す @return array<string, mixed>|null */
    public function byRefresh(string $hash): ?array
    {
        return $this->one('SELECT g.* FROM mcp_grants g JOIN users u ON u.id = g.user_id AND u.deleted_at IS NULL WHERE g.refresh_hash = ?', [$hash])
            ?? $this->one('SELECT * FROM mcp_grants WHERE prev_refresh_hash = ?', [$hash]);
    }

    /** codeを1回だけ使えるようにする。同時に2回来ても、片方だけtrue */
    public function useCode(int $id, string $at): bool
    {
        $st = $this->pdo->prepare('UPDATE mcp_grants SET code_used_at = ? WHERE id = ? AND code_used_at IS NULL AND revoked_at IS NULL');
        $st->execute([$at, $id]);
        return $st->rowCount() === 1;
    }

    /** トークンを入れかえる。$oldRefreshが今のものでなければfalse（同時の更新） */
    public function rotate(int $id, ?string $oldRefresh, string $access, string $accessExpires, string $refresh, string $refreshExpires, string $at): bool
    {
        $st = $this->pdo->prepare('UPDATE mcp_grants SET prev_refresh_hash = refresh_hash, access_hash = ?, access_expires_at = ?, refresh_hash = ?, refresh_expires_at = ?, refreshed_at = ?
            WHERE id = ? AND refresh_hash <=> ? AND revoked_at IS NULL');
        $st->execute([$access, $accessExpires, $refresh, $refreshExpires, $at, $id, $oldRefresh]);
        return $st->rowCount() === 1;
    }

    /** @return array<string, mixed>|null */
    public function userByAccess(string $hash, string $now): ?array
    {
        return $this->one('SELECT u.*, g.id AS grant_id, c.name AS mcp_client FROM mcp_grants g JOIN users u ON u.id = g.user_id
            JOIN oauth_clients c ON c.id = g.client_id
            WHERE g.access_hash = ? AND g.access_expires_at > ? AND g.revoked_at IS NULL AND u.deleted_at IS NULL', [$hash, $now]);
    }

    public function touch(int $id, string $at): void
    {
        $this->pdo->prepare('UPDATE mcp_grants SET last_used_at = ? WHERE id = ?')->execute([$at, $id]);
    }

    public function revoke(int $id, string $at): void
    {
        $this->pdo->prepare('UPDATE mcp_grants SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')->execute([$at, $id]);
    }

    public function revokeFor(int $id, int $userId, string $at): bool
    {
        $st = $this->pdo->prepare('UPDATE mcp_grants SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL');
        $st->execute([$at, $id, $userId]);
        return $st->rowCount() === 1;
    }

    /** 今つながっているもの @return list<array<string, mixed>> */
    public function activeFor(int $userId, string $now): array
    {
        $st = $this->pdo->prepare('SELECT g.id, c.name, g.redirect_uri, g.last_used_at, g.created_at FROM mcp_grants g JOIN oauth_clients c ON c.id = g.client_id
            WHERE g.user_id = ? AND g.revoked_at IS NULL AND g.refresh_expires_at > ? ORDER BY g.id DESC');
        $st->execute([$userId, $now]);
        return $st->fetchAll();
    }

    /** @param list<mixed> $params @return array<string, mixed>|null */
    private function one(string $sql, array $params): ?array
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        return $st->fetch() ?: null;
    }
}
