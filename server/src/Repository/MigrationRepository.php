<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 番号つきのSQLファイルを順に流し、schema_migrations に記録する（docs/03_database.md の4章） */
final class MigrationRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @return list<string> 適用したファイル名 */
    public function migrate(string $dir): array
    {
        $this->pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (
            version VARCHAR(64) NOT NULL PRIMARY KEY,
            applied_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');
        $done = array_flip($this->pdo->query('SELECT version FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN));
        $files = glob(rtrim($dir, '/') . '/*.sql') ?: [];
        sort($files);
        $applied = [];
        foreach ($files as $file) {
            $version = basename($file, '.sql');
            if (isset($done[$version])) {
                continue;
            }
            foreach (self::statements((string)file_get_contents($file)) as $i => $sql) {
                try {
                    $this->pdo->exec($sql);
                } catch (\PDOException $e) {
                    // DDLは自動でコミットされるので、それまでの文は残る。どこで止まったかを伝える
                    throw new \RuntimeException(sprintf(
                        '%sの%d文目で失敗しました（%s）。それより前の文で作られたものは残っています。'
                        . 'docs/03_database.mdの「マイグレーションが途中で失敗したとき」を見て、残ったものを消してから流し直してください',
                        basename($file),
                        $i + 1,
                        $e->getMessage()
                    ), 0, $e);
                }
            }
            $this->pdo->prepare('INSERT INTO schema_migrations (version) VALUES (?)')->execute([$version]);
            $applied[] = basename($file);
        }
        return $applied;
    }

    /** 行頭の -- コメントを除き、; で区切る（文字列の中に ; を書かない前提） @return list<string> */
    public static function statements(string $sql): array
    {
        $lines = array_filter(explode("\n", $sql), static fn ($l) => !str_starts_with(ltrim($l), '--'));
        $parts = array_map('trim', explode(';', implode("\n", $lines)));
        return array_values(array_filter($parts, static fn ($s) => $s !== ''));
    }
}
