<?php

declare(strict_types=1);

namespace Fbp\External;

/** Claude APIの返事のうち、使うところだけ */
final class ClaudeResponse
{
    /**
     * @param list<array<string, mixed>> $content 返ってきたcontentそのまま。続けて頼むときは手を加えずに返す
     */
    public function __construct(
        public readonly string $text,
        public readonly array $content,
        public readonly string $model,
        public readonly string $stopReason,
        public readonly int $inputTokens,
        public readonly int $outputTokens,
    ) {
    }
}
