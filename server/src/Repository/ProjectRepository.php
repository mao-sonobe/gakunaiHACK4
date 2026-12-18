<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

final class ProjectRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @return list<array<string, mixed>> */
    public function allTags(): array
    {
        return $this->pdo->query('SELECT id, name, slug, category FROM tags ORDER BY category, name')->fetchAll();
    }

    /** @param list<int> $ids @return list<int> 存在するIDだけ */
    public function existingTagIds(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $st = $this->pdo->prepare('SELECT id FROM tags WHERE id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')');
        $st->execute($ids);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    }

    public function slugExists(string $slug): bool
    {
        $st = $this->pdo->prepare('SELECT 1 FROM projects WHERE slug = ?');
        $st->execute([$slug]);
        return (bool)$st->fetchColumn();
    }

    /** slugかwidget_keyが重なったとき（同時の登録など）はnull @param array<string, mixed> $p @param list<int> $tagIds */
    public function create(array $p, array $tagIds, int $ownerId, string $origin): ?int
    {
        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare(
                'INSERT INTO projects (slug, title, summary, description, deploy_url, repo_url, repo_owner, repo_name,
                 origin_type, origin_label, visibility, widget_key, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
            )->execute([
                $p['slug'], $p['title'], $p['summary'], $p['description'], $p['deploy_url'], $p['repo_url'], $p['repo_owner'], $p['repo_name'],
                $p['origin_type'], $p['origin_label'], $p['visibility'], $p['widget_key'], $ownerId,
            ]);
            $id = (int)$this->pdo->lastInsertId();
            $this->pdo->prepare("INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'owner')")->execute([$id, $ownerId]);
            $this->replaceTags($id, $tagIds);
            $this->addOrigin($id, $origin);
            $this->pdo->commit();
            return $id;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            // 1062 = 重複キー（uq_projects_slugなど）
            if ($e instanceof \PDOException && ($e->errorInfo[1] ?? null) === 1062) {
                return null;
            }
            throw $e;
        }
    }

    /**
     * @param array<string, mixed> $fields 更新する列だけ
     * @param list<int>|null $tagIds
     * @param string|null $oldOrigin 今のdeploy_urlのオリジン
     * @param string|null $newOrigin deploy_urlを変えるときの新しいオリジン。古いほうと入れ替える（残すと、手放したドメインから送れてしまう）
     */
    public function update(int $id, array $fields, ?array $tagIds, ?string $oldOrigin, ?string $newOrigin): void
    {
        $this->pdo->beginTransaction();
        try {
            if ($fields !== []) {
                $allowed = ['title', 'summary', 'description', 'deploy_url', 'repo_url', 'repo_owner', 'repo_name', 'origin_type', 'origin_label', 'visibility'];
                $cols = array_values(array_intersect(array_keys($fields), $allowed));
                $set = implode(', ', array_map(static fn (string $c) => $c . ' = ?', $cols));
                $values = array_map(static fn (string $c) => $fields[$c], $cols);
                $this->pdo->prepare('UPDATE projects SET ' . $set . ' WHERE id = ?')->execute([...$values, $id]);
            }
            if ($tagIds !== null) {
                $this->replaceTags($id, $tagIds);
            }
            if ($newOrigin !== null && $newOrigin !== $oldOrigin) {
                $this->pdo->prepare('DELETE FROM project_origins WHERE project_id = ? AND origin = ?')->execute([$id, (string)$oldOrigin]);
                $this->addOrigin($id, $newOrigin);
            }
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    /** サムネイルを決めた結果。画像がなければpathとsourceはnull（docs/04_api.mdの「サムネイル」） */
    public function setThumbnail(int $id, ?string $path, ?string $source, string $checkedAt): void
    {
        $this->pdo->prepare('UPDATE projects SET thumbnail_path = ?, thumbnail_source = ?, thumbnail_checked_at = ? WHERE id = ?')
            ->execute([$path, $source, $checkedAt, $id]);
    }

    /** デプロイ先URLかGitHubリポジトリを変えたとき、定期処理にサムネイルを取り直させる */
    public function resetThumbnailCheck(int $id): void
    {
        $this->pdo->prepare('UPDATE projects SET thumbnail_checked_at = NULL WHERE id = ?')->execute([$id]);
    }

    /** まだサムネイルを探していない作品（作者が画像を選んだ作品は除く）。古い順 @return list<array<string, mixed>> */
    public function pendingThumbnails(int $limit): array
    {
        $st = $this->pdo->prepare("SELECT * FROM projects WHERE thumbnail_checked_at IS NULL AND deleted_at IS NULL
            AND (thumbnail_source IS NULL OR thumbnail_source <> 'upload') ORDER BY id LIMIT " . max(1, $limit));
        $st->execute();
        return $st->fetchAll();
    }

    /** @return array<string, mixed>|null */
    public function findBySlug(string $slug): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM projects WHERE slug = ? AND deleted_at IS NULL');
        $st->execute([$slug]);
        return $st->fetch() ?: null;
    }

    /** @return array<string, mixed>|null */
    public function findById(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM projects WHERE id = ? AND deleted_at IS NULL');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    /** 自分がメンバーの作品（新しい順） @return list<array<string, mixed>> */
    public function forMember(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT p.* FROM projects p JOIN project_members m ON m.project_id = p.id
            WHERE m.user_id = ? AND p.deleted_at IS NULL ORDER BY p.created_at DESC, p.id DESC');
        $st->execute([$userId]);
        return $st->fetchAll();
    }

    public function memberRole(int $projectId, int $userId): ?string
    {
        $st = $this->pdo->prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?');
        $st->execute([$projectId, $userId]);
        $role = $st->fetchColumn();
        return $role === false ? null : (string)$role;
    }

    /**
     * 公開中の作品一覧（docs/04_api.mdのGET /projects）
     * @param list<string> $tagSlugs
     * @param array{0: string, 1: string, 2: int}|null $after 前のページの最後のsort_key、created_at、id
     * @return list<array<string, mixed>> projectsの列とsort_key
     */
    public function listPublic(string $sort, array $tagSlugs, ?string $originType, ?string $q, int $limit, ?array $after = null, ?int $memberId = null): array
    {
        $where = ["p.visibility = 'public'", 'p.deleted_at IS NULL'];
        $args = [];
        if ($memberId !== null) {
            $where[] = 'EXISTS (SELECT 1 FROM project_members m WHERE m.project_id = p.id AND m.user_id = ?)';
            $args[] = $memberId;
        }
        foreach ($tagSlugs as $slug) {
            $where[] = 'EXISTS (SELECT 1 FROM project_tags pt JOIN tags t ON t.id = pt.tag_id WHERE pt.project_id = p.id AND t.slug = ?)';
            $args[] = $slug;
        }
        if ($originType !== null) {
            $where[] = 'p.origin_type = ?';
            $args[] = $originType;
        }
        if ($q !== null) {
            $where[] = '(p.title LIKE ? OR p.summary LIKE ?)';
            $like = '%' . addcslashes($q, '%_\\') . '%';
            $args[] = $like;
            $args[] = $like;
        }
        // どの並びも、最後はcreated_atとidで決める（同じ値が並んでも、ページの境目で抜けや重なりが出ない）
        [$key, $op, $direction] = match ($sort) {
            'needs_review' => ['p.review_count', '>', 'ASC'],
            'recently_updated' => ["GREATEST(COALESCE(p.last_commit_at, '1970-01-01'), COALESCE(p.last_update_log_at, '1970-01-01'))", '<', 'DESC'],
            // レビューがない作品(2)、レビューをもとに直している作品(1)、ほか(0)。同じ組の中は最近動いた順。
            // 1つの文字列にして大きい順に並べる（カーソルで続きを取れるように）
            'recommended' => ["CONCAT(CASE WHEN p.review_count = 0 THEN '2' WHEN " . self::IMPROVING_SQL . " THEN '1' ELSE '0' END, ' ',
                DATE_FORMAT(GREATEST(p.created_at, COALESCE(p.last_commit_at, '1970-01-01'), COALESCE(p.last_update_log_at, '1970-01-01')), '%Y-%m-%d %H:%i:%s.%f'))", '<', 'DESC'],
            default => ['p.created_at', '<', 'DESC'],
        };
        if ($after !== null) {
            $where[] = "({$key} {$op} ? OR ({$key} = ? AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))))";
            array_push($args, $after[0], $after[0], $after[1], $after[1], $after[2]);
        }
        $st = $this->pdo->prepare("SELECT p.*, {$key} AS sort_key FROM projects p WHERE " . implode(' AND ', $where)
            . " ORDER BY {$key} {$direction}, p.created_at DESC, p.id DESC LIMIT " . $limit);
        $st->execute($args);
        return $st->fetchAll();
    }

    /** 作者がレビューをもとに直している作品か（p.idを使う） */
    private const IMPROVING_SQL = "(EXISTS (SELECT 1 FROM reviews r WHERE r.project_id = p.id AND r.status = 'submitted' AND r.author_status IN ('planned', 'done'))
        OR EXISTS (SELECT 1 FROM update_logs ul JOIN update_log_reviews ulr ON ulr.update_log_id = ul.id WHERE ul.project_id = p.id))";

    /** @param list<int> $projectIds @return list<int> レビューをもとに直している作品のID */
    public function improvingIds(array $projectIds): array
    {
        if ($projectIds === []) {
            return [];
        }
        $st = $this->pdo->prepare('SELECT p.id FROM projects p WHERE p.id IN (' . implode(',', array_fill(0, count($projectIds), '?')) . ') AND ' . self::IMPROVING_SQL);
        $st->execute($projectIds);
        return array_map('intval', $st->fetchAll(\PDO::FETCH_COLUMN));
    }

    /** 自分がレビューを送った公開の作品。送った日が新しい順 @return list<array<string, mixed>> */
    public function reviewedBy(int $userId): array
    {
        $st = $this->pdo->prepare("SELECT p.* FROM projects p
            JOIN (SELECT project_id, MAX(submitted_at) AS last_at FROM reviews WHERE reviewer_id = ? AND status = 'submitted' GROUP BY project_id) r
              ON r.project_id = p.id
            WHERE p.visibility = 'public' AND p.deleted_at IS NULL ORDER BY r.last_at DESC, p.id DESC");
        $st->execute([$userId]);
        return $st->fetchAll();
    }

    /** 公開の作品がある人を、表示名の部分一致で探す @return list<array{id: int, display_name: string, project_count: int}> */
    public function searchMembers(string $q, int $limit): array
    {
        $st = $this->pdo->prepare("SELECT u.id, u.display_name, COUNT(DISTINCT p.id) AS project_count FROM users u
            JOIN project_members m ON m.user_id = u.id
            JOIN projects p ON p.id = m.project_id AND p.visibility = 'public' AND p.deleted_at IS NULL
            WHERE u.deleted_at IS NULL AND u.display_name LIKE ?
            GROUP BY u.id, u.display_name ORDER BY project_count DESC, u.id LIMIT " . max(1, $limit));
        $st->execute(['%' . addcslashes($q, '%_\\') . '%']);
        return array_map(static fn (array $r) => ['id' => (int)$r['id'], 'display_name' => $r['display_name'], 'project_count' => (int)$r['project_count']], $st->fetchAll());
    }

    /** @param list<int> $projectIds @return array<int, list<array{slug: string, name: string}>> */
    public function tagsFor(array $projectIds): array
    {
        $out = [];
        if ($projectIds === []) {
            return $out;
        }
        $st = $this->pdo->prepare('SELECT pt.project_id, t.slug, t.name FROM project_tags pt JOIN tags t ON t.id = pt.tag_id
            WHERE pt.project_id IN (' . implode(',', array_fill(0, count($projectIds), '?')) . ') ORDER BY t.name');
        $st->execute($projectIds);
        foreach ($st->fetchAll() as $r) {
            $out[(int)$r['project_id']][] = ['slug' => $r['slug'], 'name' => $r['name']];
        }
        return $out;
    }

    /** @param list<int> $projectIds @return array<int, list<array{id: string, display_name: string}>> */
    public function membersFor(array $projectIds): array
    {
        $out = [];
        if ($projectIds === []) {
            return $out;
        }
        // received_reviewsは、その人の作品（チームの作品を含む）に届いたレビューの合計。多い人のアイコンを光らせる
        $st = $this->pdo->prepare('SELECT m.project_id, m.role, u.id, u.display_name, u.affiliation,
            (SELECT COALESCE(SUM(p2.review_count), 0) FROM project_members m2 JOIN projects p2 ON p2.id = m2.project_id AND p2.deleted_at IS NULL
              WHERE m2.user_id = u.id) AS received_reviews
            FROM project_members m JOIN users u ON u.id = m.user_id
            WHERE m.project_id IN (' . implode(',', array_fill(0, count($projectIds), '?')) . ") AND u.deleted_at IS NULL
            ORDER BY m.role = 'owner' DESC, m.joined_at");
        $st->execute($projectIds);
        foreach ($st->fetchAll() as $r) {
            $out[(int)$r['project_id']][] = [
                'id' => (string)$r['id'],
                'display_name' => $r['display_name'],
                'role' => (string)$r['role'],
                'affiliation' => (string)$r['affiliation'],
                'received_reviews' => (int)$r['received_reviews'],
            ];
        }
        return $out;
    }

    /** @return list<string> */
    public function origins(int $projectId): array
    {
        $st = $this->pdo->prepare('SELECT origin FROM project_origins WHERE project_id = ? ORDER BY id');
        $st->execute([$projectId]);
        return $st->fetchAll(PDO::FETCH_COLUMN);
    }

    /** @param list<int> $tagIds */
    private function replaceTags(int $projectId, array $tagIds): void
    {
        $this->pdo->prepare('DELETE FROM project_tags WHERE project_id = ?')->execute([$projectId]);
        $st = $this->pdo->prepare('INSERT INTO project_tags (project_id, tag_id) VALUES (?, ?)');
        foreach (array_unique($tagIds) as $tagId) {
            $st->execute([$projectId, $tagId]);
        }
    }

    private function addOrigin(int $projectId, string $origin): void
    {
        $this->pdo->prepare('INSERT IGNORE INTO project_origins (project_id, origin) VALUES (?, ?)')->execute([$projectId, $origin]);
    }
}
