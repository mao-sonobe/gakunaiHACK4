<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 定期処理の最終実行時刻（jobs）。二重に動かないように行をロックして見る */
final class JobRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * 始めてよければ開始時刻を入れて true。間隔が来ていない、または別の実行が動いている間は false
     */
    public function tryStart(string $name, string $now, string $dueBefore, string $staleBefore): bool
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare('INSERT IGNORE INTO jobs (name) VALUES (?)')->execute([$name]);
            $st = $this->pdo->prepare('SELECT * FROM jobs WHERE name = ? FOR UPDATE');
            $st->execute([$name]);
            $j = $st->fetch();
            $running = $j['last_started_at'] !== null && ($j['last_finished_at'] === null || $j['last_finished_at'] < $j['last_started_at'])
                && $j['last_started_at'] > $staleBefore;
            $due = $j['last_started_at'] === null || $j['last_started_at'] <= $dueBefore;
            if ($running || !$due) {
                $this->pdo->commit();
                return false;
            }
            $this->pdo->prepare("UPDATE jobs SET last_started_at = ?, last_status = 'running', last_error = NULL WHERE name = ?")->execute([$now, $name]);
            $this->pdo->commit();
            return true;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public function finish(string $name, string $now, ?string $error): void
    {
        $this->pdo->prepare('UPDATE jobs SET last_finished_at = ?, last_status = ?, last_error = ? WHERE name = ?')
            ->execute([$now, $error === null ? 'ok' : 'error', $error === null ? null : mb_substr($error, 0, 500), $name]);
    }
}
