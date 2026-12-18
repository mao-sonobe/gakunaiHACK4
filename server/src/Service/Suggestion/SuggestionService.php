<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\SuggestionRepository;
use Fbp\Service\ReviewPresenter;
use Fbp\Service\Time;
use Fbp\Support\Clock;

/** AI改善提案のAPI（docs/04_api.md、docs/07_ai.mdの2章）。依頼はqueuedで保存するだけで、AIはworkerが呼ぶ */
final class SuggestionService
{
    private const LIST_LIMIT = 20;

    public function __construct(
        private SuggestionRepository $suggestions,
        private ProjectRepository $projects,
        private ReviewPresenter $presenter,
        private SettingsRepository $settings,
        private ?AiQuota $quota,
        private Clock $clock,
    ) {
    }

    /** @param array<string, mixed> $user @return array{id: string, status: string} */
    public function request(string $slug, array $user): array
    {
        $project = $this->memberProject($slug, $user);
        if ($this->quota === null) {
            throw new HttpException(503, 'ai_unavailable', 'AIのサービスにつながりませんでした。時間をおいてもう一度試してください');
        }
        try {
            $this->quota->check((int)$project['id']);
        } catch (AiLimitReachedException $e) {
            throw new HttpException(429, 'ai_limit', $e->getMessage(), [], $e->retryAfterSeconds);
        }
        if ($this->presenter->forPrompt($project)['reviews'] === []) {
            throw new HttpException(422, 'no_readable_reviews', '解放済みのレビューがありません');
        }
        $id = $this->suggestions->create((int)$project['id'], (int)$user['id'], (string)$this->settings->get('ai.model'));
        return ['id' => (string)$id, 'status' => 'queued'];
    }

    /** @param array<string, mixed> $user @return array{data: list<array<string, mixed>>, meta: array<string, mixed>} */
    public function list(string $slug, array $user): array
    {
        $project = $this->memberProject($slug, $user);
        $rows = $this->suggestions->listForProject((int)$project['id'], self::LIST_LIMIT);
        $items = $this->suggestions->itemsFor(array_map(static fn ($r) => (int)$r['id'], $rows));
        $data = array_map(fn ($r) => $this->present($r, $items[(int)$r['id']] ?? []), $rows);
        // server_ai：チームのキーでサーバーが作れるか。falseなら画面はこの仕組みを出さない
        return ['data' => $data, 'meta' => $this->limitMeta((int)$project['id']) + ['server_ai' => $this->quota !== null]];
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    public function show(int $id, array $user): array
    {
        $row = $this->suggestions->find($id);
        if ($row === null || $this->projects->memberRole((int)$row['project_id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        return $this->present($row, $this->suggestions->itemsFor([$id])[$id] ?? []);
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    public function decide(int $itemId, mixed $decision, array $user): array
    {
        $item = $this->suggestions->findItem($itemId);
        if ($item === null || $this->projects->memberRole((int)$item['project_id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        if (!in_array($decision, ['adopted', 'skipped', null], true)) {
            throw HttpException::validation(['decision' => 'adopted、skipped、nullのどれかです']);
        }
        $at = $decision === null ? null : $this->clock->now()->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s.v');
        $this->suggestions->decideItem($itemId, $decision ?? 'none', $at);
        return $this->presentItem((array)$this->suggestions->findItem($itemId));
    }

    /** @return array{remaining_today: int, limit_reason: ?string} */
    private function limitMeta(int $projectId): array
    {
        if ($this->quota === null) {
            return ['remaining_today' => 0, 'limit_reason' => null];
        }
        try {
            $this->quota->check($projectId);
        } catch (AiLimitReachedException $e) {
            return ['remaining_today' => 0, 'limit_reason' => $e->kind];
        }
        return ['remaining_today' => $this->quota->remainingToday($projectId), 'limit_reason' => null];
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    private function memberProject(string $slug, array $user): array
    {
        $p = $this->projects->findBySlug($slug);
        if ($p === null || $this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        return $p;
    }

    /**
     * @param array<string, mixed> $r
     * @param list<array<string, mixed>> $items
     * @return array<string, mixed>
     */
    private function present(array $r, array $items): array
    {
        $summary = is_string($r['input_summary'] ?? null) ? (array)json_decode((string)$r['input_summary'], true) : null;
        $status = (string)$r['status'];
        $error = (string)($r['error'] ?? '');
        return [
            'id' => (string)$r['id'],
            'status' => $status,
            'created_at' => Time::iso((string)$r['created_at']),
            'review_count' => isset($summary['review_count']) ? (int)$summary['review_count'] : null,
            'file_count' => isset($summary['file_count']) ? (int)$summary['file_count'] : null,
            'repo_read' => isset($summary['repo_read']) ? (bool)$summary['repo_read'] : null,
            'failure_reason' => $status !== 'failed' ? null : ($error === 'invalid_output' ? 'invalid_output' : 'ai_unavailable'),
            'overall' => $status === 'done' ? ($summary['overall'] ?? null) : null,
            'items' => $status === 'done' ? array_map(fn ($i) => $this->presentItem($i), $items) : [],
        ];
    }

    /** @param array<string, mixed> $i @return array<string, mixed> */
    private function presentItem(array $i): array
    {
        $json = static fn ($v) => is_string($v) ? (array)json_decode($v, true) : [];
        return [
            'id' => (string)$i['id'],
            'rank' => (int)$i['rank'],
            'title' => (string)$i['title'],
            'rationale' => (string)$i['rationale'],
            'evidence_review_ids' => array_map('strval', $json($i['evidence_review_ids'])),
            'evidence_behavior' => $i['evidence_behavior'],
            'consistency' => (string)$i['consistency'],
            'consistency_note' => $i['consistency_note'],
            'related_files' => $json($i['related_files']),
            'steps' => $json($i['steps']),
            'prompt' => (string)$i['prompt'],
            'effort' => (string)$i['effort'],
            'decision' => $i['decision'] === 'none' ? null : (string)$i['decision'],
        ];
    }
}
