<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** AI改善提案の依頼と候補（ai_suggestions、ai_suggestion_items。docs/07_ai.mdの2章） */
final class SuggestionRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function create(int $projectId, int $userId, string $model): int
    {
        $st = $this->pdo->prepare("INSERT INTO ai_suggestions (project_id, requested_by, status, model) VALUES (?, ?, 'queued', ?)");
        $st->execute([$projectId, $userId, $model]);
        return (int)$this->pdo->lastInsertId();
    }

    /** @return array<string, mixed>|null */
    public function find(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM ai_suggestions WHERE id = ?');
        $st->execute([$id]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    /** @return list<array<string, mixed>> 新しい順 */
    public function listForProject(int $projectId, int $limit): array
    {
        $st = $this->pdo->prepare('SELECT * FROM ai_suggestions WHERE project_id = ? ORDER BY created_at DESC, id DESC LIMIT ' . max(1, $limit));
        $st->execute([$projectId]);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    }

    /**
     * @param list<int> $suggestionIds
     * @return array<int, list<array<string, mixed>>> 依頼ごとの候補（rankの順）
     */
    public function itemsFor(array $suggestionIds): array
    {
        if ($suggestionIds === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($suggestionIds), '?'));
        $st = $this->pdo->prepare("SELECT * FROM ai_suggestion_items WHERE suggestion_id IN ($in) ORDER BY suggestion_id, `rank`");
        $st->execute($suggestionIds);
        $out = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $out[(int)$row['suggestion_id']][] = $row;
        }
        return $out;
    }

    /** @return array<string, mixed>|null 候補と、その作品のID */
    public function findItem(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT i.*, s.project_id FROM ai_suggestion_items i JOIN ai_suggestions s ON s.id = i.suggestion_id WHERE i.id = ?');
        $st->execute([$id]);
        $row = $st->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    public function decideItem(int $id, string $decision, ?string $decidedAt): void
    {
        $st = $this->pdo->prepare('UPDATE ai_suggestion_items SET decision = ?, decided_at = ? WHERE id = ?');
        $st->execute([$decision, $decidedAt, $id]);
    }

    /** 止まったまま残ったrunningを失敗にする（自動ではやり直さない） */
    public function failStale(string $startedBefore): int
    {
        $st = $this->pdo->prepare("UPDATE ai_suggestions SET status = 'failed', error = 'worker_stopped', finished_at = CURRENT_TIMESTAMP(3)
            WHERE status = 'running' AND started_at < ?");
        $st->execute([$startedBefore]);
        return $st->rowCount();
    }

    /** いちばん古いqueuedを1件取って、runningにする。取れなければnull */
    public function claimNext(): ?int
    {
        $id = $this->pdo->query("SELECT id FROM ai_suggestions WHERE status = 'queued' ORDER BY id LIMIT 1")->fetchColumn();
        if ($id === false) {
            return null;
        }
        $st = $this->pdo->prepare("UPDATE ai_suggestions SET status = 'running', started_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND status = 'queued'");
        $st->execute([(int)$id]);
        return $st->rowCount() === 1 ? (int)$id : null;
    }

    /** @param array<string, mixed> $summary */
    public function saveInput(int $id, array $summary): void
    {
        $st = $this->pdo->prepare('UPDATE ai_suggestions SET input_summary = ? WHERE id = ?');
        $st->execute([json_encode($summary, JSON_UNESCAPED_UNICODE), $id]);
    }

    /** @param list<array<string, mixed>> $items */
    public function saveDone(int $id, string $model, int $in, int $out, string $raw, ?string $overall, array $items): void
    {
        $this->pdo->beginTransaction();
        try {
            $summary = $this->find($id)['input_summary'] ?? null;
            $summary = is_string($summary) ? (array)json_decode($summary, true) : [];
            $summary['overall'] = $overall;
            $st = $this->pdo->prepare("UPDATE ai_suggestions SET status = 'done', model = ?, input_tokens = ?, output_tokens = ?, raw_output = ?,
                input_summary = ?, finished_at = CURRENT_TIMESTAMP(3) WHERE id = ?");
            $st->execute([$model, $in, $out, $raw, json_encode($summary, JSON_UNESCAPED_UNICODE), $id]);
            $ins = $this->pdo->prepare('INSERT INTO ai_suggestion_items
                (suggestion_id, `rank`, title, rationale, evidence_review_ids, evidence_behavior, consistency, consistency_note, related_files, steps, prompt, effort)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($items as $i => $it) {
                $ins->execute([
                    $id,
                    (int)($it['rank'] ?? $i + 1),
                    mb_substr((string)$it['title'], 0, 120),
                    (string)$it['rationale'],
                    json_encode(array_values(array_map('strval', (array)($it['evidence_review_ids'] ?? [])))),
                    $it['evidence_behavior'] ?? null,
                    (string)($it['consistency'] ?? 'unclear'),
                    isset($it['consistency_note']) ? mb_substr((string)$it['consistency_note'], 0, 300) : null,
                    json_encode(array_values((array)($it['related_files'] ?? [])), JSON_UNESCAPED_UNICODE),
                    json_encode(array_values((array)($it['steps'] ?? [])), JSON_UNESCAPED_UNICODE),
                    (string)($it['prompt'] ?? ''),
                    (string)($it['effort'] ?? 'M'),
                ]);
            }
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public function saveFailed(int $id, string $reason, ?int $in = null, ?int $out = null, ?string $raw = null): void
    {
        $st = $this->pdo->prepare("UPDATE ai_suggestions SET status = 'failed', error = ?, input_tokens = ?, output_tokens = ?, raw_output = ?,
            finished_at = CURRENT_TIMESTAMP(3) WHERE id = ?");
        $st->execute([mb_substr($reason, 0, 500), $in, $out, $raw, $id]);
    }
}
