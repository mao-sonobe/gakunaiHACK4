<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

use Fbp\Support\Config;

/**
 * プロンプトに入れる量の上限（docs/07_ai.mdの3.1、3.3、3.4、4.2）
 * 費用と精度を見ながら変える値なので、config.phpのai.promptから読む
 */
final class PromptLimits
{
    public function __construct(
        public readonly int $maxTotalChars,
        public readonly int $maxReviews,
        public readonly int $maxDescriptionChars,
        public readonly int $maxTreeLines,
        public readonly int $maxFiles,
        public readonly int $maxFileLines,
        public readonly int $maxFileTotalChars,
    ) {
    }

    public static function fromConfig(Config $config): self
    {
        return new self(
            (int) $config->require('ai.prompt.max_total_chars'),
            (int) $config->require('ai.prompt.max_reviews'),
            (int) $config->require('ai.prompt.max_description_chars'),
            (int) $config->require('ai.prompt.max_tree_lines'),
            (int) $config->require('ai.prompt.max_files'),
            (int) $config->require('ai.prompt.max_file_lines'),
            (int) $config->require('ai.prompt.max_file_total_chars'),
        );
    }
}
