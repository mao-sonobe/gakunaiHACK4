<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/** AIの出力が検証に通らなかった。errorsはAIに「1回だけ直して」と頼むときにそのまま渡す */
final class InvalidOutputException extends \RuntimeException
{
    /** @param list<string> $errors */
    public function __construct(public readonly array $errors)
    {
        parent::__construct('AIの出力がスキーマに合いません：' . implode(' / ', $errors));
    }
}
