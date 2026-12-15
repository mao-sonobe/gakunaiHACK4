<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Support\Config;

/** 作品の登録・更新・一覧・詳細（docs/04_api.md の /projects） */
final class ProjectService
{
    private const ORIGIN_TYPES = ['hackathon', 'personal', 'class', 'other'];
    private const VISIBILITIES = ['public', 'private'];
    private const SORTS = ['new', 'needs_review', 'recently_updated'];

    public function __construct(private ProjectRepository $projects, private Config $config)
    {
    }

    /** @return list<array<string, mixed>> */
    public function tags(): array
    {
        return array_map(static fn (array $t) => ['id' => (string)$t['id'], 'name' => $t['name'], 'slug' => $t['slug'], 'category' => $t['category']], $this->projects->allTags());
    }

    /** @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed> */
    public function create(array $user, array $b): array
    {
        [$fields, $tagIds, $origin] = $this->validate($b, true);
        $fields['slug'] = $this->newSlug((string)$fields['title']);
        $fields['widget_key'] = bin2hex(random_bytes(16));
        $this->projects->create($fields, $tagIds ?? [], (int)$user['id'], (string)$origin);
        return $this->detail((string)$fields['slug'], $user);
    }

    /** @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed> */
    public function update(string $slug, array $user, array $b): array
    {
        $p = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        if ($this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::forbidden();
        }
        [$fields, $tagIds, $origin] = $this->validate($b, false);
        $this->projects->update((int)$p['id'], $fields, $tagIds, $origin);
        return $this->detail($slug, $user);
    }

    /** @param array<string, mixed>|null $viewer @return array<string, mixed> */
    public function detail(string $slug, ?array $viewer): array
    {
        $p = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        $role = $viewer === null ? null : $this->projects->memberRole((int)$p['id'], (int)$viewer['id']);
        // 非公開の作品は、メンバー以外には存在も見せない
        if ($p['visibility'] !== 'public' && $role === null) {
            throw HttpException::notFound();
        }
        $out = $this->presentMany([$p])[0];
        $out['description'] = $p['description'];
        $out['repo_url'] = $p['repo_url'];
        $out['visibility'] = $p['visibility'];
        $out['my_role'] = $role;
        if ($role !== null) {
            // widget_key は作者にだけ返す
            $out['widget_key'] = $p['widget_key'];
            $out['origins'] = $this->projects->origins((int)$p['id']);
        }
        return $out;
    }

    /** @param array<string, string> $query @return list<array<string, mixed>> */
    public function list(array $query): array
    {
        $sort = in_array($query['sort'] ?? 'new', self::SORTS, true) ? ($query['sort'] ?? 'new') : 'new';
        $tags = array_values(array_filter(array_map('trim', explode(',', (string)($query['tag'] ?? ''))), static fn (string $s) => $s !== ''));
        $origin = in_array($query['origin'] ?? '', self::ORIGIN_TYPES, true) ? $query['origin'] : null;
        $q = trim((string)($query['q'] ?? ''));
        $limit = (int)$this->config->get('limits.project_list_max', 100);
        return $this->presentMany($this->projects->listPublic($sort, $tags, $origin, $q === '' ? null : $q, max(1, $limit)));
    }

    /** @param list<array<string, mixed>> $rows @return list<array<string, mixed>> */
    private function presentMany(array $rows): array
    {
        $ids = array_map(static fn (array $p) => (int)$p['id'], $rows);
        $tags = $this->projects->tagsFor($ids);
        $members = $this->projects->membersFor($ids);
        return array_map(static function (array $p) use ($tags, $members): array {
            $id = (int)$p['id'];
            $times = array_filter([$p['last_commit_at'], $p['last_update_log_at']]);
            return [
                'id' => (string)$id,
                'slug' => $p['slug'],
                'title' => $p['title'],
                'summary' => $p['summary'],
                'deploy_url' => $p['deploy_url'],
                'thumbnail_url' => null, // スクリーンショットは次の段で入れる
                'tags' => $tags[$id] ?? [],
                'origin' => ['type' => $p['origin_type'], 'label' => $p['origin_label']],
                'review_count' => (int)$p['review_count'],
                'last_activity_at' => $times === [] ? null : self::iso((string)max($times)),
                'widget_connected' => $p['widget_connected_at'] !== null,
                'members' => $members[$id] ?? [],
            ];
        }, $rows);
    }

    /**
     * @param array<string, mixed> $b
     * @return array{0: array<string, mixed>, 1: list<int>|null, 2: string|null} 列、タグID、追加するオリジン
     */
    private function validate(array $b, bool $creating): array
    {
        $errors = [];
        $fields = [];
        $tagIds = null;
        $origin = null;
        $has = static fn (string $k) => $creating || array_key_exists($k, $b);
        $len = static fn (string $s) => mb_strlen($s);

        if ($has('title')) {
            $v = trim((string)($b['title'] ?? ''));
            $len($v) >= 1 && $len($v) <= 80 ? $fields['title'] = $v : $errors['title'] = '1〜80文字で入力してください';
        }
        if ($has('summary')) {
            $v = trim((string)($b['summary'] ?? ''));
            $len($v) >= 1 && $len($v) <= 140 ? $fields['summary'] = $v : $errors['summary'] = '1〜140文字で入力してください';
        }
        if ($has('description')) {
            $v = trim((string)($b['description'] ?? ''));
            $max = (int)$this->config->get('limits.project_description_max', 10000);
            $len($v) <= $max ? $fields['description'] = ($v === '' ? null : $v) : $errors['description'] = $max . '文字以内で入力してください';
        }
        if ($has('deploy_url')) {
            $v = trim((string)($b['deploy_url'] ?? ''));
            $o = self::originOf($v);
            if ($o === null || strlen($v) > 500) {
                $errors['deploy_url'] = 'https://で始まるURLを入力してください';
            } else {
                $fields['deploy_url'] = $v;
                $origin = $o;
            }
        }
        if ($has('repo_url')) {
            $v = trim((string)($b['repo_url'] ?? ''));
            if ($v === '') {
                $fields += ['repo_url' => null, 'repo_owner' => null, 'repo_name' => null];
            } elseif (preg_match('#^https://github\.com/([A-Za-z0-9-]{1,39})/([A-Za-z0-9._-]{1,100})/?$#', $v, $m) === 1) {
                $name = preg_replace('/\.git$/', '', $m[2]);
                $fields += ['repo_url' => 'https://github.com/' . $m[1] . '/' . $name, 'repo_owner' => $m[1], 'repo_name' => $name];
            } else {
                $errors['repo_url'] = 'https://github.com/持ち主/リポジトリ名 の形で入力してください';
            }
        }
        if ($has('origin_type')) {
            $v = (string)($b['origin_type'] ?? 'hackathon');
            in_array($v, self::ORIGIN_TYPES, true) ? $fields['origin_type'] = $v : $errors['origin_type'] = '選択肢から選んでください';
        }
        if ($has('origin_label')) {
            $v = trim((string)($b['origin_label'] ?? ''));
            $len($v) <= 100 ? $fields['origin_label'] = ($v === '' ? null : $v) : $errors['origin_label'] = '100文字以内で入力してください';
        }
        if ($has('visibility')) {
            $v = (string)($b['visibility'] ?? 'public');
            in_array($v, self::VISIBILITIES, true) ? $fields['visibility'] = $v : $errors['visibility'] = '選択肢から選んでください';
        }
        if ($has('tag_ids')) {
            $raw = $b['tag_ids'] ?? [];
            $max = (int)$this->config->get('limits.project_tags_max', 10);
            if (!is_array($raw) || count($raw) > $max) {
                $errors['tag_ids'] = 'タグは' . $max . '個までです';
            } else {
                $ids = array_values(array_unique(array_map('intval', $raw)));
                $found = $this->projects->existingTagIds($ids);
                count($found) === count($ids) ? $tagIds = $found : $errors['tag_ids'] = 'ないタグが含まれています';
            }
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        return [$fields, $tagIds, $origin];
    }

    /** https のURLからオリジン（scheme://host[:port]）を取り出す。https 以外は null */
    public static function originOf(string $url): ?string
    {
        $parts = parse_url($url);
        if ($parts === false || strtolower($parts['scheme'] ?? '') !== 'https' || ($parts['host'] ?? '') === '' || isset($parts['user'])) {
            return null;
        }
        $origin = 'https://' . strtolower($parts['host']);
        return isset($parts['port']) && $parts['port'] !== 443 ? $origin . ':' . $parts['port'] : $origin;
    }

    /** 作品名の英数字から slug を作る。英数字がなければランダム。重複したら後ろに足す */
    private function newSlug(string $title): string
    {
        $base = trim((string)preg_replace('/[^a-z0-9]+/', '-', strtolower($title)), '-');
        $base = $base === '' ? 'p-' . bin2hex(random_bytes(3)) : substr($base, 0, 50);
        $slug = $base;
        while ($this->projects->slugExists($slug)) {
            $slug = $base . '-' . bin2hex(random_bytes(2));
        }
        return $slug;
    }

    private static function iso(string $dbTime): string
    {
        return (new \DateTimeImmutable($dbTime, new \DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z');
    }
}
