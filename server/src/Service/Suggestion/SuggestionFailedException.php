<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/**
 * 直してもらっても、AIの出力が検証に通らなかった（docs/07_ai.mdの4.4）
 * 画面には「提案を作れませんでした」と出し、回数は消費しない（8章）
 */
final class SuggestionFailedException extends \RuntimeException
{
    /**
     * @param list<string> $errors 最後の出力のエラー
     */
    public function __construct(
        public readonly array $errors,
        public readonly string $rawOutput,
        public readonly int $inputTokens,
        public readonly int $outputTokens,
    ) {
        parent::__construct('直してもらっても、AIの出力がスキーマに合いません：' . implode(' / ', $errors));
    }
}
