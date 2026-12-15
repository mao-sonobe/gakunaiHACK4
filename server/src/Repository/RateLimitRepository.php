<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** rate_limits テーブルで回数を数える（docs/03_database.md の3.19） */
final class RateLimitRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** 期間内の合計回数 */
    public function count(string $bucket, string $since): int
    {
        $st = $this->pdo->prepare('SELECT COALESCE(SUM(count), 0) FROM rate_limits WHERE bucket = ? AND window_start >= ?');
        $st->execute([$bucket, $since]);
        return (int)$st->fetchColumn();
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
