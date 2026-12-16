<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** rate_limitsテーブルで回数を数える（docs/03_database.mdの3.19） */
final class RateLimitRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** 期間内の1分ごとの枠と回数（古い順） @return array<string, int> */
    public function windows(string $bucket, string $since): array
    {
        $st = $this->pdo->prepare('SELECT window_start, count FROM rate_limits WHERE bucket = ? AND window_start >= ? ORDER BY window_start');
        $st->execute([$bucket, $since]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_KEY_PAIR));
    }

    /** 1分ごとの枠に1回足す */
    public function hit(string $bucket, string $minute): void
    {
        $this->pdo->prepare('INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
            ON DUPLICATE KEY UPDATE count = count + 1')->execute([$bucket, $minute]);
    }

    public function reset(string $bucket): void
    {
        $this->pdo->prepare('DELETE FROM rate_limits WHERE bucket = ?')->execute([$bucket]);
    }
}
