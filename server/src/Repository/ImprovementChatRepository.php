<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 付箋1枚（付箋のない前のレビューは1件）について作者とAIが話したやり取りの記録（improvement_chats、improvement_chat_messages） */
final class ImprovementChatRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function transaction(callable $fn): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $out = $fn();
            $this->pdo->commit();
            return $out;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public function create(int $projectId, ?int $pinId, ?int $reviewId, int $userId, ?int $grantId): int
    {
        $st = $this->pdo->prepare('INSERT INTO improvement_chats (project_id, pin_id, review_id, user_id, mcp_grant_id) VALUES (?, ?, ?, ?, ?)');
        $st->execute([$projectId, $pinId, $reviewId, $userId, $grantId]);
        return (int)$this->pdo->lastInsertId();
    }

    /** 書き足すために、行を押さえて読む @return array<string, mixed>|null */
    public function findForUpdate(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM improvement_chats WHERE id = ? FOR UPDATE');
        $st->execute([$id]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    /** @return array<string, mixed>|null */
    public function find(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM improvement_chats WHERE id = ?');
        $st->execute([$id]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    /** @param list<array{role: string, text: string}> $messages */
    public function append(int $chatId, array $messages): void
    {
        $st = $this->pdo->prepare('INSERT INTO improvement_chat_messages (chat_id, role, body) VALUES (?, ?, ?)');
        foreach ($messages as $m) {
            $st->execute([$chatId, $m['role'], $m['text']]);
        }
        $this->pdo->prepare('UPDATE improvement_chats SET message_count = message_count + ?, updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?')
            ->execute([count($messages), $chatId]);
    }

    /** 作品について自分が話した会話（新しい順）。話したAIの名前付き @return list<array<string, mixed>> */
    public function listForProject(int $projectId, int $userId): array
    {
        $st = $this->pdo->prepare('SELECT c.*, o.name AS client_name FROM improvement_chats c
            LEFT JOIN mcp_grants g ON g.id = c.mcp_grant_id
            LEFT JOIN oauth_clients o ON o.id = g.client_id
            WHERE c.project_id = ? AND c.user_id = ? ORDER BY c.updated_at DESC, c.id DESC');
        $st->execute([$projectId, $userId]);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    }

    /** @param list<int> $chatIds @return array<int, list<array<string, mixed>>> 会話ごとの発言（古い順） */
    public function messagesFor(array $chatIds): array
    {
        if ($chatIds === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($chatIds), '?'));
        $st = $this->pdo->prepare("SELECT chat_id, role, body, created_at FROM improvement_chat_messages WHERE chat_id IN ({$in}) ORDER BY id");
        $st->execute(array_values($chatIds));
        $out = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $m) {
            $out[(int)$m['chat_id']][] = $m;
        }
        return $out;
    }

    public function delete(int $chatId): void
    {
        $this->pdo->prepare('DELETE FROM improvement_chat_messages WHERE chat_id = ?')->execute([$chatId]);
        $this->pdo->prepare('DELETE FROM improvement_chats WHERE id = ?')->execute([$chatId]);
    }
}
