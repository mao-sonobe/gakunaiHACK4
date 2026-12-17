<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/** PromptBuilderが組み立てた結果。reviewIdsとrepoFilesは、OutputValidatorで出力と突き合わせるのに使う */
final class BuiltPrompt
{
    /**
     * @param list<string> $reviewIds 実際にプロンプトに入れたレビューのID
     * @param list<string> $repoFiles ファイル構成にあるパス（リポジトリを読めなかったときは空）
     * @param list<string> $trimmed 上限を超えたために削ったもの（ai_suggestions.input_summaryに残す）
     */
    public function __construct(
        public readonly string $system,
        public readonly string $user,
        public readonly array $reviewIds,
        public readonly array $repoFiles,
        public readonly bool $repoAvailable,
        public readonly array $trimmed,
    ) {
    }

    public function totalChars(): int
    {
        return mb_strlen($this->system) + mb_strlen($this->user);
    }
}
