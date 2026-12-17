<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

use Fbp\External\ClaudeClient;
use Fbp\External\ClaudeRequestFailedException;
use Fbp\External\ClaudeUnavailableException;

/**
 * 組み立てたプロンプトをAIに送り、出力を検証する（docs/07_ai.mdの2章、4.4）
 * 検証に通らなければ、エラーを付けて1回だけ直してもらう。それでもだめならSuggestionFailedException
 *
 * ai_suggestionsの状態を変える処理と、回数の数え方は呼び出し側で行う
 */
final class SuggestionGenerator
{
    public function __construct(
        private readonly ClaudeClient $client,
        private readonly OutputValidator $validator,
    ) {
    }

    /**
     * @param string $model settingsのai.model
     * @throws ClaudeUnavailableException
     * @throws ClaudeRequestFailedException
     * @throws SuggestionFailedException
     */
    public function generate(string $model, BuiltPrompt $prompt): GeneratedSuggestion
    {
        $messages = [['role' => 'user', 'content' => $prompt->user]];
        $first = $this->client->send($model, $prompt->system, $messages);
        $inputTokens = $first->inputTokens;
        $outputTokens = $first->outputTokens;

        try {
            return $this->accept($first->text, $prompt, $first->model, $inputTokens, $outputTokens, 1);
        } catch (InvalidOutputException $e) {
            $errors = $e->errors;
        }

        // AIの返事は手を加えずに会話へ戻す（考えた過程のブロックも含めて返さないと、APIに断られることがある）
        $messages[] = ['role' => 'assistant', 'content' => $first->content];
        $messages[] = ['role' => 'user', 'content' => $this->repairRequest($errors)];
        $second = $this->client->send($model, $prompt->system, $messages);
        $inputTokens += $second->inputTokens;
        $outputTokens += $second->outputTokens;

        try {
            return $this->accept($second->text, $prompt, $second->model, $inputTokens, $outputTokens, 2);
        } catch (InvalidOutputException $e) {
            throw new SuggestionFailedException($e->errors, $second->text, $inputTokens, $outputTokens);
        }
    }

    /** @throws InvalidOutputException */
    private function accept(string $text, BuiltPrompt $prompt, string $model, int $inputTokens, int $outputTokens, int $attempts): GeneratedSuggestion
    {
        $result = $this->validator->validate($this->stripCodeFence($text), $prompt->reviewIds, $prompt->repoFiles);
        return new GeneratedSuggestion($result['overall'], $result['items'], $model, $inputTokens, $outputTokens, $text, $attempts);
    }

    /** @param list<string> $errors */
    private function repairRequest(array $errors): string
    {
        $lines = ['出力が指定したJSONスキーマに合いませんでした。次の点を直して、JSONだけをもう一度出力してください。'];
        foreach ($errors as $error) {
            $lines[] = "- {$error}";
        }
        return implode("\n", $lines);
    }

    /**
     * 「JSONだけ」と頼んでも```jsonで囲んで返すことがあるので、囲みだけを外す
     * 中身の誤りはここでは直さず、OutputValidatorに任せる
     */
    private function stripCodeFence(string $text): string
    {
        $trimmed = trim($text);
        if (preg_match('/\A```[a-zA-Z]*\R(.*)\R```\z/s', $trimmed, $matches) === 1) {
            return $matches[1];
        }
        return $trimmed;
    }
}
