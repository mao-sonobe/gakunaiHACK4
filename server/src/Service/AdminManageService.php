<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\AdminRepository;

/**
 * 運営の管理（S-18）：ユーザー、作品、設定。呼ぶ前に AuthService::requireAdmin() で運営かを確かめる。
 * 変えたことは audit_logs に残す（docs/09_security_privacy.md の4章）
 */
final class AdminManageService
{
    /**
     * 運営の画面で変えられる設定。種類と範囲を決めておき、それ以外のキーは受け付けない。
     * 解放の対象外にする権限（unlock.exempt_roles）とAIのモデル名は、間違えると影響が大きいので画面からは変えない
     * @var array<string, array{type: string, label: string, min?: int, max?: int, options?: list<string>}>
     */
    public const SETTINGS = [
        'unlock.mode' => ['type' => 'enum', 'label' => '解放のしかた', 'options' => ['all_after_one', 'one_for_one']],
        'unlock.alumni_counts' => ['type' => 'bool', 'label' => 'OB・OGのレビューも解放に数える'],
        'review.edit_hours' => ['type' => 'int', 'label' => '提出のあと直せる時間（時間）', 'min' => 0, 'max' => 168],
        'ai.daily_limit_per_project' => ['type' => 'int', 'label' => 'AI改善提案の1作品1日の回数', 'min' => 0, 'max' => 50],
        'tracking.retention_days' => ['type' => 'int', 'label' => '行動の記録を残す日数', 'min' => 7, 'max' => 730],
        'reminder.days_since_update' => ['type' => 'int', 'label' => '更新が止まったと知らせるまでの日数', 'min' => 7, 'max' => 365],
        'mcp.per_minute' => ['type' => 'int', 'label' => 'Claudeから1人が1分に呼べる回数', 'min' => 1, 'max' => 600],
        'badge.popular_reviews' => ['type' => 'int', 'label' => 'アイコンを青く光らせる、届いたレビューの数', 'min' => 1, 'max' => 1000],
    ];

    private const PAGE = 50;

    /** @param string $uploadDir 消した人のプロフィール画像を消すための置き場所 */
    public function __construct(private AdminRepository $repo, private string $uploadDir = '')
    {
    }

    /** GET /admin/users @param array<string, mixed> $q @return array{data: list<array<string, mixed>>, meta: array<string, int>} */
    public function users(array $q): array
    {
        $search = self::search($q);
        $aff = in_array($q['affiliation'] ?? null, ['campus', 'alumni', 'pending'], true) ? (string)$q['affiliation'] : null;
        $page = self::page($q);
        $rows = $this->repo->users($search, $aff, self::PAGE, ($page - 1) * self::PAGE);
        return [
            'data' => array_map(static fn ($u) => [
                'id' => (string)$u['id'],
                'email' => $u['email'],
                'display_name' => $u['display_name'],
                'role' => $u['role'],
                'affiliation' => $u['affiliation'],
                'email_verified' => $u['email_verified_at'] !== null,
                'project_count' => (int)$u['project_count'],
                'review_count' => (int)$u['review_count'],
                'last_login_at' => Time::iso($u['last_login_at']),
                'created_at' => Time::iso($u['created_at']),
            ], $rows),
            'meta' => ['total' => $this->repo->userCount($search, $aff), 'page' => $page, 'per_page' => self::PAGE],
        ];
    }

    /**
     * PATCH /admin/users/{id}：権限（role）と所属（affiliation）。
     * 自分の運営の権限は外せない。運営が0人になる変更も断る（だれも運営の画面に入れなくなるため）
     * @param array<string, mixed> $admin @param array<string, mixed> $b @return array<string, string>
     */
    public function updateUser(int $id, array $admin, array $b): array
    {
        $fields = [];
        $errors = [];
        if (array_key_exists('role', $b)) {
            in_array($b['role'], ['member', 'admin'], true) ? $fields['role'] = $b['role'] : $errors['role'] = '権限が正しくありません';
        }
        if (array_key_exists('affiliation', $b)) {
            in_array($b['affiliation'], ['campus', 'alumni', 'pending'], true) ? $fields['affiliation'] = $b['affiliation'] : $errors['affiliation'] = '所属が正しくありません';
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        if ($fields === []) {
            throw HttpException::validation(['role' => '変える項目がありません']);
        }
        return $this->repo->transaction(function () use ($id, $admin, $fields): array {
            $user = $this->repo->lockUser($id) ?? throw HttpException::notFound();
            if (($fields['role'] ?? $user['role']) !== 'admin' && $user['role'] === 'admin') {
                if ($id === (int)$admin['id']) {
                    throw new HttpException(409, 'conflict', '自分の運営の権限は外せません。ほかの運営の人に頼んでください');
                }
                if ($this->repo->lockAdminCount() <= 1) {
                    throw new HttpException(409, 'conflict', '運営が1人もいなくなるので外せません');
                }
            }
            $changed = array_filter($fields, static fn ($v, $k) => $user[$k] !== $v, ARRAY_FILTER_USE_BOTH);
            if ($changed !== []) {
                $this->repo->updateUser($id, $changed);
                $this->repo->audit((int)$admin['id'], 'admin.user_update', 'user', $id, [
                    'before' => array_intersect_key($user, $changed),
                    'after' => $changed,
                ]);
            }
            return ['id' => (string)$id, 'role' => $fields['role'] ?? (string)$user['role'], 'affiliation' => $fields['affiliation'] ?? (string)$user['affiliation']];
        });
    }

    /**
     * DELETE /admin/users/{id}：ユーザーを消す。自分は消せない。運営が0人になる消し方も断る。
     * この人だけがメンバーの作品も一緒に消す（だれも直せない作品が一覧に残らないように）
     * @param array<string, mixed> $admin @return array{deleted_projects: int}
     */
    public function deleteUser(int $id, array $admin): array
    {
        if ($id === (int)$admin['id']) {
            throw new HttpException(409, 'conflict', '自分は消せません。ほかの運営の人に頼んでください');
        }
        $avatar = null;
        $projects = $this->repo->transaction(function () use ($id, $admin, &$avatar): array {
            $user = $this->repo->lockUser($id) ?? throw HttpException::notFound();
            if ($user['role'] === 'admin' && $this->repo->lockAdminCount() <= 1) {
                throw new HttpException(409, 'conflict', '運営が1人もいなくなるので消せません');
            }
            $projects = $this->repo->soloProjectIds($id);
            foreach ($projects as $pid) {
                $this->repo->deleteProject($pid);
            }
            $this->repo->deleteUser($id);
            $avatar = $user['avatar_path'] ?? null;
            $this->repo->audit((int)$admin['id'], 'admin.user_delete', 'user', $id, [
                'display_name' => $user['display_name'],
                'deleted_projects' => $projects,
            ]);
            return $projects;
        });
        if (is_string($avatar) && $avatar !== '' && $this->uploadDir !== '') {
            @unlink($this->uploadDir . '/' . $avatar);
        }
        return ['deleted_projects' => count($projects)];
    }

    /** GET /admin/projects @param array<string, mixed> $q @return array{data: list<array<string, mixed>>, meta: array<string, int>} */
    public function projects(array $q): array
    {
        $search = self::search($q);
        $vis = in_array($q['visibility'] ?? null, ['public', 'private'], true) ? (string)$q['visibility'] : null;
        $page = self::page($q);
        $rows = $this->repo->projects($search, $vis, self::PAGE, ($page - 1) * self::PAGE);
        return [
            'data' => array_map(static function ($p) {
                $last = max((string)($p['last_commit_at'] ?? ''), (string)($p['last_update_log_at'] ?? ''));
                return [
                    'id' => (string)$p['id'],
                    'slug' => $p['slug'],
                    'title' => $p['title'],
                    'visibility' => $p['visibility'],
                    'review_count' => (int)$p['review_count'],
                    'widget_connected' => $p['widget_connected_at'] !== null,
                    'members' => (string)($p['member_names'] ?? ''),
                    'last_activity_at' => $last === '' ? null : Time::iso($last),
                    'created_at' => Time::iso($p['created_at']),
                ];
            }, $rows),
            'meta' => ['total' => $this->repo->projectCount($search, $vis), 'page' => $page, 'per_page' => self::PAGE],
        ];
    }

    /** PATCH /admin/projects/{id}：公開と非公開の切り替え @param array<string, mixed> $admin @param array<string, mixed> $b @return array<string, string> */
    public function updateProject(int $id, array $admin, array $b): array
    {
        $vis = $b['visibility'] ?? null;
        if (!in_array($vis, ['public', 'private'], true)) {
            throw HttpException::validation(['visibility' => '公開か非公開を選んでください']);
        }
        $p = $this->repo->findProject($id) ?? throw HttpException::notFound();
        if ($p['visibility'] !== $vis) {
            $this->repo->setProjectVisibility($id, $vis);
            $this->repo->audit((int)$admin['id'], 'admin.project_visibility', 'project', $id, ['before' => $p['visibility'], 'after' => $vis]);
        }
        return ['id' => (string)$id, 'visibility' => $vis];
    }

    /** DELETE /admin/projects/{id}：作品を消す。届いたレビューは消さない @param array<string, mixed> $admin */
    public function deleteProject(int $id, array $admin): void
    {
        $p = $this->repo->findProject($id) ?? throw HttpException::notFound();
        $this->repo->deleteProject($id);
        $this->repo->audit((int)$admin['id'], 'admin.project_delete', 'project', $id, ['slug' => $p['slug']]);
    }

    /** GET /admin/settings：変えられる設定と、いまの値 @return list<array<string, mixed>> */
    public function settings(): array
    {
        $values = $this->repo->settings(array_keys(self::SETTINGS));
        $out = [];
        foreach (self::SETTINGS as $key => $def) {
            $out[] = ['key' => $key, 'value' => $values[$key] ?? null] + $def;
        }
        return $out;
    }

    /**
     * PATCH /admin/settings：{ "キー": 値 } をまとめて変える。1つでも誤りがあれば何も変えない
     * @param array<string, mixed> $admin @param array<string, mixed> $b @return list<array<string, mixed>>
     */
    public function updateSettings(array $admin, array $b): array
    {
        if ($b === [] || array_is_list($b)) {
            throw HttpException::validation(['settings' => '変える設定がありません']);
        }
        $errors = [];
        $clean = [];
        foreach ($b as $key => $value) {
            $def = self::SETTINGS[$key] ?? null;
            if ($def === null) {
                $errors[$key] = 'この設定は画面から変えられません';
                continue;
            }
            $ok = match ($def['type']) {
                'bool' => is_bool($value),
                'enum' => is_string($value) && in_array($value, $def['options'] ?? [], true),
                'int' => is_int($value) && $value >= ($def['min'] ?? PHP_INT_MIN) && $value <= ($def['max'] ?? PHP_INT_MAX),
                default => false,
            };
            if (!$ok) {
                $errors[$key] = $def['type'] === 'int' ? "{$def['min']}〜{$def['max']}の整数で入れてください" : '値が正しくありません';
                continue;
            }
            $clean[$key] = $value;
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        $this->repo->transaction(function () use ($clean, $admin): void {
            $before = $this->repo->settings(array_keys($clean));
            // 全解放方式から1対1方式に変えるときは、それまで読めていたレビューを読めたままにする（docs/08_business_rules.mdの1.5）
            if (($clean['unlock.mode'] ?? null) === 'one_for_one' && ($before['unlock.mode'] ?? null) !== 'one_for_one') {
                $this->repo->keepReadableUnlocks();
            }
            foreach ($clean as $k => $v) {
                $this->repo->putSetting($k, $v);
            }
            $this->repo->audit((int)$admin['id'], 'admin.settings_update', 'settings', null, ['before' => $before, 'after' => $clean]);
        });
        return $this->settings();
    }

    /** @param array<string, mixed> $q */
    private static function search(array $q): string
    {
        return is_string($q['q'] ?? null) ? mb_substr(trim($q['q']), 0, 100) : '';
    }

    /** @param array<string, mixed> $q */
    private static function page(array $q): int
    {
        $p = filter_var($q['page'] ?? 1, FILTER_VALIDATE_INT);
        return $p === false ? 1 : max(1, min(1000, $p));
    }
}
