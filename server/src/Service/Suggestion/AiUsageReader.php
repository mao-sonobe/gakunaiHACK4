<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/** AIを使った回数と量を読む。日時はUTCの'Y-m-d H:i:s'で、sinceを含みuntilを含まない */
interface AiUsageReader
{
    /** その作品の依頼の数（失敗したものを除く） */
    public function countRequests(int $projectId, string $since, string $until): int;

    /** @return list<array{model: string, input_tokens: int, output_tokens: int}> */
    public function tokensByModel(string $since, string $until): array;
}
