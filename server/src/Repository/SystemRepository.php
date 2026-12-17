<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

final class SystemRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    public function ping(): bool
    {
        return (int)$this->pdo->query('SELECT 1')->fetchColumn() === 1;
    }

    public function schemaVersion(): ?string
    {
        try {
            $v = $this->pdo->query('SELECT MAX(version) FROM schema_migrations')->fetchColumn();
            return $v === false || $v === null ? null : (string)$v;
        } catch (\PDOException $e) {
            // マイグレーションの前（テーブルがない：1146）だけnullにする。ほかのエラーは隠さない
            if (($e->errorInfo[1] ?? null) !== 1146) {
                throw $e;
            }
            return null;
        }
    }
}
