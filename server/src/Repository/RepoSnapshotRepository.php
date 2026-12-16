<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** repo_snapshots への記録と、projects の最終コミット日の更新（docs/03_database.md の3.6） */
final class RepoSnapshotRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @param array{default_branch: ?string, last_commit_at: ?string, commits_last_30d: int, is_public: bool, error: ?string} $s */
    public function record(int $projectId, string $fetchedAt, array $s): void
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare(
                'INSERT INTO repo_snapshots (project_id, fetched_at, default_branch, last_commit_at, commits_last_30d, is_public, error)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            )->execute([$projectId, $fetchedAt, $s['default_branch'], $s['last_commit_at'], $s['commits_last_30d'], $s['is_public'] ? 1 : 0, $s['error']]);
            // 失敗したときは前の最終コミット日を残す
            if ($s['error'] === null) {
                $this->pdo->prepare('UPDATE projects SET last_commit_at = ?, repo_synced_at = ? WHERE id = ?')
                    ->execute([$s['last_commit_at'], $fetchedAt, $projectId]);
            } else {
                $this->pdo->prepare('UPDATE projects SET repo_synced_at = ? WHERE id = ?')->execute([$fetchedAt, $projectId]);
            }
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /** @return list<array<string, mixed>> リポジトリが登録されている作品（定期処理用） */
    public function projectsWithRepo(): array
    {
        return $this->pdo->query('SELECT * FROM projects WHERE repo_owner IS NOT NULL AND deleted_at IS NULL ORDER BY id')->fetchAll();
    }
}
