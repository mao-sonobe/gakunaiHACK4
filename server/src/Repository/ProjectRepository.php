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

    /** @param array<string, mixed> $p @param list<int> $tagIds */
    public function create(array $p, array $tagIds, int $ownerId, string $origin): int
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
            throw $e;
        }
    }

    /** @param array<string, mixed> $fields 更新する列だけ @param list<int>|null $tagIds */
    public function update(int $id, array $fields, ?array $tagIds, ?string $origin): void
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
            if ($origin !== null) {
                $this->addOrigin($id, $origin);
            }
            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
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

    public function memberRole(int $projectId, int $userId): ?string
    {
        $st = $this->pdo->prepare('SELECT role FROM project_members WHERE project_id = ? AND user_id = ?');
        $st->execute([$projectId, $userId]);
        $role = $st->fetchColumn();
        return $role === false ? null : (string)$role;
    }

    /**
     * 公開中の作品一覧（docs/04_api.md の GET /projects）
     * @param list<string> $tagSlugs
     * @return list<array<string, mixed>>
     */
    public function listPublic(string $sort, array $tagSlugs, ?string $originType, ?string $q, int $limit): array
    {
        $where = ["p.visibility = 'public'", 'p.deleted_at IS NULL'];
        $args = [];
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
        $order = match ($sort) {
            'needs_review' => 'p.review_count ASC, p.created_at DESC',
            'recently_updated' => 'GREATEST(COALESCE(p.last_commit_at, \'1970-01-01\'), COALESCE(p.last_update_log_at, \'1970-01-01\')) DESC, p.created_at DESC',
            default => 'p.created_at DESC, p.id DESC',
        };
        $st = $this->pdo->prepare('SELECT p.* FROM projects p WHERE ' . implode(' AND ', $where) . ' ORDER BY ' . $order . ' LIMIT ' . $limit);
        $st->execute($args);
        return $st->fetchAll();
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
        $st = $this->pdo->prepare('SELECT m.project_id, u.id, u.display_name FROM project_members m JOIN users u ON u.id = m.user_id
            WHERE m.project_id IN (' . implode(',', array_fill(0, count($projectIds), '?')) . ") AND u.deleted_at IS NULL
            ORDER BY m.role = 'owner' DESC, m.joined_at");
        $st->execute($projectIds);
        foreach ($st->fetchAll() as $r) {
            $out[(int)$r['project_id']][] = ['id' => (string)$r['id'], 'display_name' => $r['display_name']];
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
