<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/** AIの利用上限に達した。APIは429と`Retry-After`を返す（docs/04_api.md、docs/07_ai.mdの8章） */
final class AiLimitReachedException extends \RuntimeException
{
    public const DAILY = 'daily';
    public const MONTHLY = 'monthly';

    public function __construct(
        public readonly string $kind,
        public readonly int $retryAfterSeconds,
    ) {
        parent::__construct($kind === self::MONTHLY
            ? '今月はAIの利用上限に達しました'
            : 'この作品の今日の改善提案の回数を使い切りました');
    }
}
