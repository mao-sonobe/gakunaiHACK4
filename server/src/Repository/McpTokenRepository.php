<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

final class McpTokenRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function create(int $userId, string $name, string $hash): int
    {
        $this->pdo->prepare('INSERT INTO mcp_tokens (user_id, name, token_hash) VALUES (?, ?, ?)')->execute([$userId, $name, $hash]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @return list<array<string, mixed>> */
    public function listFor(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT id, name, last_used_at, revoked_at, created_at FROM mcp_tokens WHERE user_id = ? ORDER BY id DESC');
        $st->execute([$userId]);
        return $st->fetchAll();
    }

    public function countActive(int $userId): int
    {
        $st = $this->pdo->prepare('SELECT COUNT(*) FROM mcp_tokens WHERE user_id = ? AND revoked_at IS NULL');
        $st->execute([$userId]);
        return (int)$st->fetchColumn();
    }

    public function revoke(int $id, int $userId, string $at): bool
    {
        $st = $this->pdo->prepare('UPDATE mcp_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL');
        $st->execute([$at, $id, $userId]);
        return $st->rowCount() > 0;
    }

    /** 有効なトークンの持ち主（退会していない人） @return array<string, mixed>|null */
    public function userByHash(string $hash): ?array
    {
        $st = $this->pdo->prepare('SELECT u.*, t.id AS token_id, t.name AS mcp_client FROM mcp_tokens t JOIN users u ON u.id = t.user_id
            WHERE t.token_hash = ? AND t.revoked_at IS NULL AND u.deleted_at IS NULL');
        $st->execute([$hash]);
        return $st->fetch() ?: null;
    }

    public function touch(int $tokenId, string $at): void
    {
        $this->pdo->prepare('UPDATE mcp_tokens SET last_used_at = ? WHERE id = ?')->execute([$at, $tokenId]);
    }

    /** レビューを待っている公開作品（自分がメンバーでなく、まだレビューを提出していないもの。レビューが少ない順） @return list<array<string, mixed>> */
    public function reviewTargets(int $userId, int $limit): array
    {
        $st = $this->pdo->prepare('SELECT p.slug, p.title, p.summary, p.deploy_url, p.review_count FROM projects p
            WHERE p.visibility = \'public\' AND p.deleted_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = ?)
              AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.project_id = p.id AND r.reviewer_id = ? AND r.status <> \'draft\')
            ORDER BY p.review_count ASC, p.created_at DESC LIMIT ' . max(1, min(20, $limit)));
        $st->execute([$userId, $userId]);
        return $st->fetchAll();
    }
}
