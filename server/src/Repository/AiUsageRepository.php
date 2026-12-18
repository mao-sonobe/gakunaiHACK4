<?php

declare(strict_types=1);

namespace Fbp\Repository;

use Fbp\Service\Suggestion\AiUsageReader;
use PDO;

/** ai_suggestionsとpin_insightsから、AIを使った回数と量を数える（docs/03_database.mdの3.16、3.8.1） */
final class AiUsageRepository implements AiUsageReader
{
    public function __construct(private PDO $pdo)
    {
    }

    public function countRequests(int $projectId, string $since, string $until): int
    {
        // 失敗した依頼は回数に数えない（docs/07_ai.mdの8章）
        $st = $this->pdo->prepare("SELECT COUNT(*) FROM ai_suggestions
            WHERE project_id = ? AND created_at >= ? AND created_at < ? AND status <> 'failed'");
        $st->execute([$projectId, $since, $until]);
        return (int)$st->fetchColumn();
    }

    public function tokensByModel(string $since, string $until): array
    {
        // 失敗した依頼も、AIに届いていれば料金はかかるので含める
        // 付箋の写真の読み取り（docs/07_ai.mdの10.5）も、同じ月の上限に数える
        $st = $this->pdo->prepare("SELECT model,
                COALESCE(SUM(input_tokens), 0) AS input_tokens,
                COALESCE(SUM(output_tokens), 0) AS output_tokens
            FROM (
                SELECT model, input_tokens, output_tokens FROM ai_suggestions WHERE created_at >= ? AND created_at < ?
                UNION ALL
                SELECT model, input_tokens, output_tokens FROM pin_insights
                WHERE model IS NOT NULL AND created_at >= ? AND created_at < ?
            ) u
            GROUP BY model");
        $st->execute([$since, $until, $since, $until]);
        $rows = [];
        foreach ($st->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $rows[] = [
                'model' => (string)$row['model'],
                'input_tokens' => (int)$row['input_tokens'],
                'output_tokens' => (int)$row['output_tokens'],
            ];
        }
        return $rows;
    }
}
