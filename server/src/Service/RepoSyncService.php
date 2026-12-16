<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\GitHub\GitHubClient;
use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RepoSnapshotRepository;
use Fbp\Support\Clock;

/**
 * GitHubから最終コミット日と直近30日のコミット数を取る（docs/04_api.md の POST /projects/{slug}/repo/sync、
 * docs/02_architecture.md の定期処理「GitHub同期」）
 */
final class RepoSyncService
{
    private const DB_TIME = 'Y-m-d H:i:s.v';

    public function __construct(
        private ProjectRepository $projects,
        private RepoSnapshotRepository $snapshots,
        private GitHubClient $github,
        private Clock $clock,
    ) {
    }

    /** 作者がすぐ取り直す @param array<string, mixed> $user @return array<string, mixed> */
    public function syncBySlug(string $slug, array $user): array
    {
        $p = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        $role = $this->projects->memberRole((int)$p['id'], (int)$user['id']);
        if ($role === null) {
            throw $p['visibility'] === 'public' ? HttpException::forbidden() : HttpException::notFound();
        }
        if ($p['repo_owner'] === null) {
            throw HttpException::validation(['repo_url' => 'GitHubリポジトリが登録されていません']);
        }
        return $this->sync($p);
    }

    /** 定期処理：リポジトリのある作品を全部取り直す。1件の失敗で止めない @return array{ok: int, failed: int} */
    public function syncAll(): array
    {
        $ok = 0;
        $failed = 0;
        foreach ($this->snapshots->projectsWithRepo() as $p) {
            $this->sync($p)['error'] === null ? $ok++ : $failed++;
        }
        return ['ok' => $ok, 'failed' => $failed];
    }

    /** @param array<string, mixed> $p @return array<string, mixed> */
    public function sync(array $p): array
    {
        $now = $this->clock->now();
        $s = ['default_branch' => null, 'last_commit_at' => null, 'commits_last_30d' => 0, 'is_public' => false, 'error' => null];
        try {
            $repo = $this->github->repo((string)$p['repo_owner'], (string)$p['repo_name']);
            if ($repo === null || $repo['private']) {
                $s['error'] = 'リポジトリが見つからないか、非公開です';
            } else {
                $s['is_public'] = true;
                $s['default_branch'] = $repo['default_branch'];
                $since = $now->modify('-30 days')->format('Y-m-d\TH:i:s\Z');
                $dates = $this->github->commitDatesSince((string)$p['repo_owner'], (string)$p['repo_name'], $since);
                $s['commits_last_30d'] = count($dates);
                // 30日より前なら、ブランチに最後に push された日時を使う
                $latest = $dates[0] ?? $repo['pushed_at'];
                $s['last_commit_at'] = $latest === null ? null : self::toDb($latest);
            }
        } catch (\RuntimeException $e) {
            $s['error'] = 'GitHubから取得できませんでした';
        }
        $this->snapshots->record((int)$p['id'], $now->format(self::DB_TIME), $s);

        return [
            'is_public' => $s['is_public'],
            'default_branch' => $s['default_branch'],
            'last_commit_at' => $s['last_commit_at'] === null ? null : (new \DateTimeImmutable($s['last_commit_at'], new \DateTimeZone('UTC')))->format('Y-m-d\TH:i:s.v\Z'),
            'commits_last_30d' => $s['commits_last_30d'],
            'synced_at' => $now->format('Y-m-d\TH:i:s.v\Z'),
            'error' => $s['error'],
        ];
    }

    private static function toDb(string $iso): string
    {
        return (new \DateTimeImmutable($iso))->setTimezone(new \DateTimeZone('UTC'))->format(self::DB_TIME);
    }
}
