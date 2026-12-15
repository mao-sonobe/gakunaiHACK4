<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/** 検証を通った改善提案と、ai_suggestionsに残す記録 */
final class GeneratedSuggestion
{
    /**
     * @param list<array<string, mixed>> $items OutputValidatorでそろえた改善候補（rank付き）
     * @param int $attempts AIに頼んだ回数（1か2）
     */
    public function __construct(
        public readonly ?string $overall,
        public readonly array $items,
        public readonly string $model,
        public readonly int $inputTokens,
        public readonly int $outputTokens,
        public readonly string $rawOutput,
        public readonly int $attempts,
    ) {
    }
}
