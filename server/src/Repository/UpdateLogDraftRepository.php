<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** AIがMCPで書いた改善の記録の下書き（update_log_drafts） */
final class UpdateLogDraftRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @param list<string> $reviewIds @param list<string> $pinIds */
    public function create(int $projectId, int $userId, ?int $grantId, string $title, string $body, ?string $changeUrl, array $reviewIds, array $pinIds = []): int
    {
        $st = $this->pdo->prepare('INSERT INTO update_log_drafts (project_id, user_id, mcp_grant_id, title, body, change_url, review_ids, pin_ids) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute([$projectId, $userId, $grantId, $title, $body, $changeUrl, json_encode(array_values($reviewIds)), json_encode(array_values($pinIds))]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @return list<array<string, mixed>> 新しい順。書いたAIの名前（client_name）付き */
    public function listForProject(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT d.*, o.name AS client_name FROM update_log_drafts d
            LEFT JOIN mcp_grants g ON g.id = d.mcp_grant_id
            LEFT JOIN oauth_clients o ON o.id = g.client_id
            WHERE d.project_id = ? ORDER BY d.created_at DESC, d.id DESC LIMIT 50');
        $st->execute([$projectId]);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    }

    /** @return array<string, mixed>|null */
    public function find(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM update_log_drafts WHERE id = ?');
        $st->execute([$id]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    public function delete(int $id): void
    {
        $st = $this->pdo->prepare('DELETE FROM update_log_drafts WHERE id = ?');
        $st->execute([$id]);
    }
}
