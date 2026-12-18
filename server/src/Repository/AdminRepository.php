<?php

declare(strict_types=1);

namespace Fbp\Repository;

use PDO;

/** 運営の管理画面（S-18）で使う一覧と更新 */
final class AdminRepository
{
    public function __construct(private PDO $pdo)
    {
    }

    /** @return list<array<string, mixed>> */
    public function users(string $q, ?string $affiliation, int $limit, int $offset): array
    {
        [$where, $args] = $this->userWhere($q, $affiliation);
        $st = $this->pdo->prepare("SELECT u.id, u.email, u.display_name, u.role, u.affiliation, u.email_verified_at, u.last_login_at, u.created_at,
                (SELECT COUNT(*) FROM project_members pm JOIN projects p ON p.id = pm.project_id AND p.deleted_at IS NULL WHERE pm.user_id = u.id) AS project_count,
                (SELECT COUNT(*) FROM reviews r WHERE r.reviewer_id = u.id AND r.status = 'submitted') AS review_count
            FROM users u WHERE {$where} ORDER BY u.id DESC LIMIT " . max(1, $limit) . ' OFFSET ' . max(0, $offset));
        $st->execute($args);
        return $st->fetchAll();
    }

    public function userCount(string $q, ?string $affiliation): int
    {
        [$where, $args] = $this->userWhere($q, $affiliation);
        $st = $this->pdo->prepare("SELECT COUNT(*) FROM users u WHERE {$where}");
        $st->execute($args);
        return (int)$st->fetchColumn();
    }

    /** @return array{0: string, 1: list<mixed>} */
    private function userWhere(string $q, ?string $affiliation): array
    {
        $where = ['u.deleted_at IS NULL'];
        $args = [];
        if ($q !== '') {
            $where[] = '(u.display_name LIKE ? OR u.email LIKE ?)';
            $like = '%' . addcslashes($q, '%_\\') . '%';
            array_push($args, $like, $like);
        }
        if ($affiliation !== null) {
            $where[] = 'u.affiliation = ?';
            $args[] = $affiliation;
        }
        return [implode(' AND ', $where), $args];
    }

    /** @return array<string, mixed>|null */
    public function lockUser(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT * FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    /** 運営の人数。最後の1人を外さないために数える。行を押さえて、同時に外しても0人にならないようにする */
    public function lockAdminCount(): int
    {
        return count($this->pdo->query("SELECT id FROM users WHERE role = 'admin' AND deleted_at IS NULL FOR UPDATE")->fetchAll());
    }

    /** @param array{role?: string, affiliation?: string} $fields */
    public function updateUser(int $id, array $fields): void
    {
        if ($fields === []) {
            return;
        }
        $sets = [];
        $args = [];
        foreach (['role', 'affiliation'] as $k) {
            if (array_key_exists($k, $fields)) {
                $sets[] = "{$k} = ?";
                $args[] = $fields[$k];
            }
        }
        $args[] = $id;
        $this->pdo->prepare('UPDATE users SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($args);
    }

    /** @return list<array<string, mixed>> */
    public function projects(string $q, ?string $visibility, int $limit, int $offset): array
    {
        [$where, $args] = $this->projectWhere($q, $visibility);
        $st = $this->pdo->prepare("SELECT p.id, p.slug, p.title, p.visibility, p.review_count, p.created_at, p.last_commit_at, p.last_update_log_at,
                p.widget_connected_at, (SELECT GROUP_CONCAT(u.display_name ORDER BY pm.user_id SEPARATOR '、') FROM project_members pm JOIN users u ON u.id = pm.user_id WHERE pm.project_id = p.id) AS member_names
            FROM projects p WHERE {$where} ORDER BY p.id DESC LIMIT " . max(1, $limit) . ' OFFSET ' . max(0, $offset));
        $st->execute($args);
        return $st->fetchAll();
    }

    public function projectCount(string $q, ?string $visibility): int
    {
        [$where, $args] = $this->projectWhere($q, $visibility);
        $st = $this->pdo->prepare("SELECT COUNT(*) FROM projects p WHERE {$where}");
        $st->execute($args);
        return (int)$st->fetchColumn();
    }

    /** @return array{0: string, 1: list<mixed>} */
    private function projectWhere(string $q, ?string $visibility): array
    {
        $where = ['p.deleted_at IS NULL'];
        $args = [];
        if ($q !== '') {
            $where[] = '(p.title LIKE ? OR p.slug LIKE ?)';
            $like = '%' . addcslashes($q, '%_\\') . '%';
            array_push($args, $like, $like);
        }
        if ($visibility !== null) {
            $where[] = 'p.visibility = ?';
            $args[] = $visibility;
        }
        return [implode(' AND ', $where), $args];
    }

    /** @return array<string, mixed>|null */
    public function findProject(int $id): ?array
    {
        $st = $this->pdo->prepare('SELECT id, slug, visibility FROM projects WHERE id = ? AND deleted_at IS NULL');
        $st->execute([$id]);
        return $st->fetch() ?: null;
    }

    /** 作品を消す（論理削除）。届いたレビューは消さない（docs/08_business_rules.md の6章） */
    public function deleteProject(int $id): void
    {
        $this->pdo->prepare('UPDATE projects SET deleted_at = CURRENT_TIMESTAMP(3) WHERE id = ? AND deleted_at IS NULL')->execute([$id]);
        // 付箋についてAIと話した会話の記録は、作者のためだけのものなので消す（docs/07_ai.mdの9.8）
        $this->pdo->prepare('DELETE m FROM improvement_chat_messages m JOIN improvement_chats c ON c.id = m.chat_id WHERE c.project_id = ?')->execute([$id]);
        $this->pdo->prepare('DELETE FROM improvement_chats WHERE project_id = ?')->execute([$id]);
    }

    /** この人のほかに、消していないメンバーがいない作品（この人を消すと、だれも直せなくなる作品） @return list<int> */
    public function soloProjectIds(int $userId): array
    {
        $st = $this->pdo->prepare('SELECT p.id FROM projects p JOIN project_members m ON m.project_id = p.id AND m.user_id = ?
            WHERE p.deleted_at IS NULL AND NOT EXISTS (
                SELECT 1 FROM project_members o JOIN users u ON u.id = o.user_id AND u.deleted_at IS NULL
                WHERE o.project_id = p.id AND o.user_id <> ?)');
        $st->execute([$userId, $userId]);
        return array_map('intval', $st->fetchAll(PDO::FETCH_COLUMN));
    }

    /**
     * ユーザーを消す（論理削除）。レビューは残し、名前は「退会したユーザー」と出す（docs/08_business_rules.md の6章）。
     * 同じメールアドレスでまた登録できるよう、メールアドレスは使われない形に置き換え、ログインもできなくする
     */
    public function deleteUser(int $id): void
    {
        $this->pdo->prepare("UPDATE users SET deleted_at = CURRENT_TIMESTAMP(3), email = CONCAT('deleted-', id, '@deleted.invalid'),
            password_hash = '', role = 'member', avatar_path = NULL WHERE id = ? AND deleted_at IS NULL")->execute([$id]);
        // この人がAIと話した会話の記録も消す（docs/07_ai.mdの9.8）
        $this->pdo->prepare('DELETE m FROM improvement_chat_messages m JOIN improvement_chats c ON c.id = m.chat_id WHERE c.user_id = ?')->execute([$id]);
        $this->pdo->prepare('DELETE FROM improvement_chats WHERE user_id = ?')->execute([$id]);
    }

    public function setProjectVisibility(int $id, string $visibility): void
    {
        $this->pdo->prepare('UPDATE projects SET visibility = ? WHERE id = ?')->execute([$visibility, $id]);
    }

    /** @param list<string> $keys @return array<string, mixed> */
    public function settings(array $keys): array
    {
        if ($keys === []) {
            return [];
        }
        $in = implode(',', array_fill(0, count($keys), '?'));
        $st = $this->pdo->prepare("SELECT `key`, value FROM settings WHERE `key` IN ({$in})");
        $st->execute($keys);
        $out = [];
        foreach ($st->fetchAll() as $row) {
            $out[(string)$row['key']] = json_decode((string)$row['value'], true);
        }
        return $out;
    }

    public function putSetting(string $key, mixed $value): void
    {
        $this->pdo->prepare('INSERT INTO settings (`key`, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)')
            ->execute([$key, json_encode($value, JSON_UNESCAPED_UNICODE)]);
    }

    /**
     * 全解放方式で今読めているレビュー（クレジットが1つ以上ある作品の提出済みレビュー）を、解放済みとして保存する。
     * 1対1方式に切り替える前に呼ぶ（docs/08_business_rules.mdの1.5）
     */
    public function keepReadableUnlocks(): void
    {
        $this->pdo->exec("INSERT IGNORE INTO review_unlocks (review_id, project_id, reason)
            SELECT r.id, r.project_id, 'all_mode' FROM reviews r
            WHERE r.status = 'submitted' AND EXISTS (
                SELECT 1 FROM reviews c JOIN project_members m ON m.user_id = c.reviewer_id AND m.project_id = r.project_id
                WHERE c.status = 'submitted' AND c.counts_for_credit = 1 AND c.project_id <> r.project_id)");
    }

    /** @param array<string, mixed> $meta */
    public function audit(int $actorId, string $action, string $targetType, ?int $targetId, array $meta): void
    {
        $this->pdo->prepare('INSERT INTO audit_logs (actor_id, action, target_type, target_id, meta) VALUES (?, ?, ?, ?, ?)')
            ->execute([$actorId, $action, $targetType, $targetId, json_encode($meta, JSON_UNESCAPED_UNICODE)]);
    }

    public function transaction(callable $fn): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $out = $fn();
            $this->pdo->commit();
            return $out;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }
}
