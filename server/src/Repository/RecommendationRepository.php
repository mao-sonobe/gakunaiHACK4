<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** レビュアーにおすすめする作品の候補（docs/10_analytics.md の5章） */
final class RecommendationRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /**
     * おすすめしてよい作品。公開、削除されていない、自分がメンバーでない、自分がまだ提出していない（非表示になったものも提出済みとみなす）。
     * 下書きだけの作品は残す（書きかけを思い出してもらえるように）。新しく登録された順に $limit 件まで
     * @return list<array<string, mixed>>
     */
    public function candidates(int $userId, int $limit): array
    {
        $st = $this->pdo->prepare("SELECT p.* FROM projects p
            WHERE p.visibility = 'public' AND p.deleted_at IS NULL
              AND NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = ?)
              AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.project_id = p.id AND r.reviewer_id = ? AND r.status IN ('submitted', 'hidden'))
            ORDER BY p.created_at DESC, p.id DESC
            LIMIT " . max(1, $limit));
        $st->execute([$userId, $userId]);
        return $st->fetchAll();
    }

    /** @param list<int> $projectIds @return array<int, list<int>> 作品ID => 技術タグのID */
    public function tagIdsFor(array $projectIds): array
    {
        $out = [];
        if ($projectIds === []) {
            return $out;
        }
        $st = $this->pdo->prepare('SELECT project_id, tag_id FROM project_tags WHERE project_id IN (' . implode(',', array_fill(0, count($projectIds), '?')) . ')');
        $st->execute($projectIds);
        foreach ($st->fetchAll() as $r) {
            $out[(int)$r['project_id']][] = (int)$r['tag_id'];
        }
        return $out;
    }

    /**
     * おすすめを出したことを残し、行のIDを返す。$since より後に同じ人・同じ場所・同じ作品の行があれば、それを使う（docs/03_database.md の3.20）
     * @param list<array{project_id: int, position: int, score: float, tech: float, few_reviews: float, recency: float}> $items
     * @return list<int> $items と同じ順の行のID
     */
    public function logShown(int $userId, string $placement, array $items, string $now, string $since): array
    {
        $find = $this->pdo->prepare('SELECT id FROM recommendations WHERE user_id = ? AND project_id = ? AND placement = ? AND shown_at > ? ORDER BY shown_at DESC LIMIT 1');
        $insert = $this->pdo->prepare('INSERT INTO recommendations (user_id, project_id, placement, position, score, tech, few_reviews, recency, shown_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $ids = [];
        foreach ($items as $it) {
            $find->execute([$userId, $it['project_id'], $placement, $since]);
            $id = $find->fetchColumn();
            if ($id === false) {
                $insert->execute([$userId, $it['project_id'], $placement, $it['position'], round($it['score'], 4), round($it['tech'], 4), round($it['few_reviews'], 4), round($it['recency'], 4), $now]);
                $id = $this->pdo->lastInsertId();
            }
            $ids[] = (int)$id;
        }
        return $ids;
    }

    /** 押したことを残す。2回目からは日時を変えない @return bool その人に出したおすすめがあったか */
    public function markClicked(int $id, int $userId, string $now): bool
    {
        $st = $this->pdo->prepare('SELECT 1 FROM recommendations WHERE id = ? AND user_id = ?');
        $st->execute([$id, $userId]);
        if ($st->fetchColumn() === false) {
            return false;
        }
        $this->pdo->prepare('UPDATE recommendations SET clicked_at = ? WHERE id = ? AND clicked_at IS NULL')->execute([$now, $id]);
        return true;
    }

    /** ユーザーの得意な技術 @return list<int> */
    public function userTagIds(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT tag_id FROM user_tags WHERE user_id = ?');
        $st->execute([$userId]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    }
}
