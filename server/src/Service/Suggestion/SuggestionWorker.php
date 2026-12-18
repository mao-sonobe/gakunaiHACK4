<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

use Fbp\External\ClaudeRequestFailedException;
use Fbp\External\ClaudeUnavailableException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\SuggestionRepository;
use Fbp\Service\ReviewPresenter;
use Fbp\Support\Clock;

/**
 * workerが待ち行列から1件ずつ改善提案を作る（docs/07_ai.mdの2章の「実行のしかた」）
 * いまは、行動ログとGitHubのリポジトリは入れず、解放済みのレビューだけで作る（repo_readはfalse）
 */
final class SuggestionWorker
{
    private const STALE_SEC = 300;

    public function __construct(
        private SuggestionRepository $suggestions,
        private ProjectRepository $projects,
        private ReviewPresenter $presenter,
        private PromptBuilder $builder,
        private SuggestionGenerator $generator,
        private Clock $clock,
    ) {
    }

    /** @return string|null 処理した結果のひとこと。待ち行列が空ならnull */
    public function runOne(): ?string
    {
        $stale = $this->clock->now()->setTimezone(new \DateTimeZone('UTC'))->modify('-' . self::STALE_SEC . ' seconds')->format('Y-m-d H:i:s.v');
        $this->suggestions->failStale($stale);
        $id = $this->suggestions->claimNext();
        if ($id === null) {
            return null;
        }
        $row = (array)$this->suggestions->find($id);
        $project = $this->projects->findById((int)$row['project_id']);
        if ($project === null) {
            $this->suggestions->saveFailed($id, 'project_missing');
            return "id={$id} failed";
        }
        // レビューは必ずReviewPresenter（中でUnlockService::canRead()）を通す
        $reviews = $this->presenter->forPrompt($project)['reviews'];
        $prompt = $this->builder->build([
            'title' => (string)$project['title'],
            'summary' => $project['summary'] ?? null,
            'description' => $project['description'] ?? null,
        ], $reviews, null, null);
        $this->suggestions->saveInput($id, ['review_count' => count($prompt->reviewIds), 'file_count' => 0, 'repo_read' => false]);
        try {
            $r = $this->generator->generate((string)$row['model'], $prompt);
        } catch (SuggestionFailedException $e) {
            $this->suggestions->saveFailed($id, 'invalid_output', $e->inputTokens, $e->outputTokens, $e->rawOutput);
            return "id={$id} invalid_output";
        } catch (ClaudeUnavailableException | ClaudeRequestFailedException $e) {
            $this->suggestions->saveFailed($id, 'ai_unavailable: ' . $e->getMessage());
            return "id={$id} ai_unavailable";
        }
        $this->suggestions->saveDone($id, $r->model, $r->inputTokens, $r->outputTokens, $r->rawOutput, $r->overall, $r->items);
        return "id={$id} done items=" . count($r->items);
    }
}
