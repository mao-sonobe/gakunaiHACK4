<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\GitHub\GitHubClient;
use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Support\Config;

/** 作品の登録・更新・一覧・詳細（docs/04_api.mdの /projects） */
final class ProjectService
{
    private const ORIGIN_TYPES = ['hackathon', 'personal', 'class', 'other'];
    private const VISIBILITIES = ['public', 'private'];
    private const SORTS = ['new', 'needs_review', 'recently_updated', 'recommended'];
    /** 画面のパスと重なるので、slugにしない語（docs/05_screens.mdの /projects/new） */
    private const RESERVED_SLUGS = ['new'];

    /** @param int $popularReviews 届いたレビューがこの数以上のメンバーを光らせる（settingsのbadge.popular_reviews） */
    public function __construct(private ProjectRepository $projects, private Config $config, private ?GitHubClient $github = null, private int $popularReviews = 10)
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
        $id = null;
        for ($i = 0; $id === null; $i++) {
            if ($i === 5) {
                throw new \RuntimeException('重ならないslugを作れませんでした');
            }
            // 同時に同じ名前で登録されてslugが重なったら（null）、作り直す
            $fields['slug'] = $this->newSlug((string)$fields['title']);
            $fields['widget_key'] = bin2hex(random_bytes(16));
            $id = $this->projects->create($fields, $tagIds ?? [], (int)$user['id'], (string)$origin);
        }
        return $this->detail((string)$fields['slug'], $user);
    }

    /** @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed> */
    public function update(string $slug, array $user, array $b): array
    {
        $p = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        if ($this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::forbidden();
        }
        [$fields, $tagIds, $origin] = $this->validate($b, false, $p['repo_url'] === null ? null : (string)$p['repo_url']);
        $this->projects->update((int)$p['id'], $fields, $tagIds, self::originOf((string)$p['deploy_url']), $origin);
        foreach (['deploy_url', 'repo_url'] as $k) {
            if (array_key_exists($k, $fields) && $fields[$k] !== $p[$k]) {
                $this->projects->resetThumbnailCheck((int)$p['id']);
                break;
            }
        }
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
            // widget_keyは作者にだけ返す
            $out['widget_key'] = $p['widget_key'];
            $out['origins'] = $this->projects->origins((int)$p['id']);
            $out['thumbnail_source'] = $p['thumbnail_source'];
        }
        return $out;
    }

    /**
     * 作品一覧。カーソル方式のページング（docs/04_api.mdの1章）
     * @param array<string, string> $query
     * @return array{items: list<array<string, mixed>>, next_cursor: string|null}
     */
    public function page(array $query): array
    {
        $sort = in_array($query['sort'] ?? 'new', self::SORTS, true) ? ($query['sort'] ?? 'new') : 'new';
        // tag=react&tag=phpはRequestがカンマでつなぐ。並べたタグをすべて含む作品だけを返す
        $tags = array_values(array_unique(array_filter(array_map('trim', explode(',', (string)($query['tag'] ?? ''))), static fn (string $s) => $s !== '')));
        $maxTags = $this->config->int('limits.project_tags_max');
        if (count($tags) > $maxTags) {
            throw HttpException::validation(['tag' => "タグは{$maxTags}個までです"]);
        }
        $origin = in_array($query['origin'] ?? '', self::ORIGIN_TYPES, true) ? $query['origin'] : null;
        $q = trim((string)($query['q'] ?? ''));
        $limit = min($this->config->int('limits.list_page_max'), max(1, (int)($query['limit'] ?? $this->config->int('limits.list_page_size'))));
        $after = self::decodeCursor((string)($query['cursor'] ?? ''), $sort);
        $user = (string)($query['user'] ?? '');
        $memberId = ctype_digit($user) ? (int)$user : null;
        // 1件多く取り、次のページがあるかを見る
        $rows = $this->projects->listPublic($sort, $tags, $origin, $q === '' ? null : $q, $limit + 1, $after, $memberId);
        $more = count($rows) > $limit;
        $rows = array_slice($rows, 0, $limit);
        $last = $rows === [] ? null : $rows[count($rows) - 1];
        return [
            'items' => $this->presentMany($rows),
            'next_cursor' => $more && $last !== null ? self::encodeCursor($sort, $last) : null,
        ];
    }

    /** @param array<string, mixed> $row */
    private static function encodeCursor(string $sort, array $row): string
    {
        $json = json_encode([$sort, (string)$row['sort_key'], (string)$row['created_at'], (int)$row['id']], JSON_THROW_ON_ERROR);
        return rtrim(strtr(base64_encode($json), '+/', '-_'), '=');
    }

    /** @return array{0: string, 1: string, 2: int}|null前のページの最後の並び順の値、作成日時、ID */
    private static function decodeCursor(string $cursor, string $sort): ?array
    {
        if ($cursor === '') {
            return null;
        }
        $v = json_decode((string)base64_decode(strtr($cursor, '-_', '+/'), true), true);
        if (!is_array($v) || count($v) !== 4 || $v[0] !== $sort || !is_string($v[1]) || !is_string($v[2]) || !is_int($v[3])
            || preg_match('/^[\d :.-]*$/', $v[1] . $v[2]) !== 1) {
            throw HttpException::badRequest('cursorが正しくありません。最初のページから取り直してください');
        }
        return [$v[1], $v[2], $v[3]];
    }

    /** 自分がレビューを送った作品（GET /me/supported-projects） @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function supported(array $user): array
    {
        return $this->presentMany($this->projects->reviewedBy((int)$user['id']));
    }

    /** 作品一覧の検索で出すアカウント（GET /users） @return list<array{id: string, display_name: string, project_count: int}> */
    public function searchAccounts(string $q): array
    {
        $q = trim($q);
        if ($q === '') {
            return [];
        }
        $max = $this->config->int('limits.account_search_max');
        return array_map(static fn (array $u) => ['id' => (string)$u['id']] + $u, $this->projects->searchMembers(mb_substr($q, 0, 50), $max));
    }

    /** 自分の作品（GET /me/projects のもと） @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function mine(array $user): array
    {
        return $this->presentMany($this->projects->forMember((int)$user['id']));
    }

    /** 作品一覧の1件の形にする。おすすめ（RecommendationService）でも同じ形で返す @param list<array<string, mixed>> $rows @return list<array<string, mixed>> */
    public function presentMany(array $rows): array
    {
        $ids = array_map(static fn (array $p) => (int)$p['id'], $rows);
        $tags = $this->projects->tagsFor($ids);
        $members = $this->projects->membersFor($ids);
        $improving = array_flip($this->projects->improvingIds($ids));
        $popular = max(1, $this->popularReviews);
        $members = array_map(static fn (array $list) => array_map(static function (array $m) use ($popular): array {
            $m['popular'] = $m['received_reviews'] >= $popular;
            unset($m['received_reviews']);
            return $m;
        }, $list), $members);
        return array_map(static function (array $p) use ($tags, $members, $improving): array {
            $id = (int)$p['id'];
            $times = array_filter([$p['last_commit_at'], $p['last_update_log_at']]);
            return [
                'id' => (string)$id,
                'slug' => $p['slug'],
                'title' => $p['title'],
                'summary' => $p['summary'],
                'deploy_url' => $p['deploy_url'],
                'thumbnail_url' => ThumbnailService::urlFor($p),
                'tags' => $tags[$id] ?? [],
                'origin' => ['type' => $p['origin_type'], 'label' => $p['origin_label']],
                'review_count' => (int)$p['review_count'],
                'last_activity_at' => $times === [] ? null : self::iso((string)max($times)),
                'widget_connected' => $p['widget_connected_at'] !== null,
                'members' => $members[$id] ?? [],
                'reason' => (int)$p['review_count'] === 0 ? 'no_reviews' : (isset($improving[$id]) ? 'improving' : null),
            ];
        }, $rows);
    }

    /**
     * @param array<string, mixed> $b
     * @return array{0: array<string, mixed>, 1: list<int>|null, 2: string|null}列、タグID、追加するオリジン
     */
    private function validate(array $b, bool $creating, ?string $currentRepoUrl = null): array
    {
        $errors = [];
        $fields = [];
        $tagIds = null;
        $origin = null;
        $has = static fn (string $k) => $creating || array_key_exists($k, $b);
        $len = static fn (string $s) => mb_strlen($s);

        if ($has('title')) {
            $v = trim((string)($b['title'] ?? ''));
            $max = $this->config->int('limits.project_title_max');
            $len($v) >= 1 && $len($v) <= $max ? $fields['title'] = $v : $errors['title'] = "1〜{$max}文字で入力してください";
        }
        if ($has('summary')) {
            $v = trim((string)($b['summary'] ?? ''));
            $max = $this->config->int('limits.project_summary_max');
            $len($v) >= 1 && $len($v) <= $max ? $fields['summary'] = $v : $errors['summary'] = "1〜{$max}文字で入力してください";
        }
        if ($has('description')) {
            $v = trim((string)($b['description'] ?? ''));
            $max = $this->config->int('limits.project_description_max');
            $len($v) <= $max ? $fields['description'] = ($v === '' ? null : $v) : $errors['description'] = $max . '文字以内で入力してください';
        }
        if ($has('deploy_url')) {
            $v = trim((string)($b['deploy_url'] ?? ''));
            $o = self::originOf($v);
            if ($o === null || strlen($v) > $this->config->int('limits.project_url_max')) {
                $errors['deploy_url'] = 'https://で始まるURLを入力してください';
            } else {
                $fields['deploy_url'] = $v;
                $origin = $o;
            }
        }
        if ($has('repo_url')) {
            $v = trim((string)($b['repo_url'] ?? ''));
            if ($v === '') {
                // GitHubのリポジトリは必須（レビューの材料とAIの改善提案に使う）
                $errors['repo_url'] = 'GitHubのリポジトリのURLを入力してください';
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
            $max = $this->config->int('limits.project_origin_label_max');
            $len($v) <= $max ? $fields['origin_label'] = ($v === '' ? null : $v) : $errors['origin_label'] = "{$max}文字以内で入力してください";
        }
        if ($has('visibility')) {
            $v = (string)($b['visibility'] ?? 'public');
            in_array($v, self::VISIBILITIES, true) ? $fields['visibility'] = $v : $errors['visibility'] = '選択肢から選んでください';
        }
        if ($has('tag_ids')) {
            $raw = $b['tag_ids'] ?? [];
            $max = $this->config->int('limits.project_tags_max');
            if (!is_array($raw) || count($raw) > $max) {
                $errors['tag_ids'] = 'タグは' . $max . '個までです';
            } else {
                $ids = array_values(array_unique(array_map('intval', $raw)));
                $found = $this->projects->existingTagIds($ids);
                count($found) === count($ids) ? $tagIds = $found : $errors['tag_ids'] = 'ないタグが含まれています';
            }
        }
        // ほかの項目が正しいときだけGitHubに聞く（GitHub APIの回数は全員で共有している）
        if ($errors === [] && ($fields['repo_url'] ?? null) !== null && $fields['repo_url'] !== $currentRepoUrl
            && !$this->isPublicRepo((string)$fields['repo_owner'], (string)$fields['repo_name'])) {
            $errors['repo_url'] = '公開リポジトリのみ登録できます';
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        return [$fields, $tagIds, $origin];
    }

    /** GitHubにつながらないときは、登録を止めない（公開かどうかは定期の同期でも確かめる） */
    private function isPublicRepo(string $owner, string $name): bool
    {
        if ($this->github === null) {
            return true;
        }
        try {
            $repo = $this->github->repo($owner, $name);
        } catch (\RuntimeException) {
            return true;
        }
        return $repo !== null && !$repo['private'];
    }

    /** httpsのURLからオリジン（scheme://host[:port]）を取り出す。https以外はnull */
    public static function originOf(string $url): ?string
    {
        $parts = parse_url($url);
        if ($parts === false || strtolower($parts['scheme'] ?? '') !== 'https' || ($parts['host'] ?? '') === '' || isset($parts['user'])) {
            return null;
        }
        $origin = 'https://' . strtolower($parts['host']);
        return isset($parts['port']) && $parts['port'] !== 443 ? $origin . ':' . $parts['port'] : $origin;
    }

    /** 作品名の英数字からslugを作る。英数字がなければランダム。重複したら後ろに足す */
    private function newSlug(string $title): string
    {
        $base = trim((string)preg_replace('/[^a-z0-9]+/', '-', strtolower($title)), '-');
        $base = $base === '' ? 'p-' . bin2hex(random_bytes(3)) : substr($base, 0, 50);
        $slug = $base;
        while (in_array($slug, self::RESERVED_SLUGS, true) || $this->projects->slugExists($slug)) {
            $slug = $base . '-' . bin2hex(random_bytes(2));
        }
        return $slug;
    }

    private static function iso(string $dbTime): string
    {
        return (new \DateTimeImmutable($dbTime, new \DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z');
    }
}
