<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\GitHub\GitHubClient;
use Fbp\GitHub\HttpGitHubClient;
use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\RepoSnapshotRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\ProjectService;
use Fbp\Service\RateLimiter;
use Fbp\Service\RepoSyncService;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use RuntimeException;

final class RepoSyncServiceTest extends DbTestCase
{
    /** @var array<string, array<string, mixed>|null|false> falseは通信失敗 */
    private array $repos = [];
    /** @var array<string, list<string>> */
    private array $commits = [];
    private ?string $lastSince = null;

    private function service(string $now = '2026-12-16 00:00:00'): RepoSyncService
    {
        $clock = new Clock(new DateTimeImmutable($now, new DateTimeZone('UTC')));
        return new RepoSyncService(
            new ProjectRepository($this->pdo),
            new RepoSnapshotRepository($this->pdo),
            $this->github(),
            $clock,
            new RateLimiter(new RateLimitRepository($this->pdo), $clock),
            new Config([]),
        );
    }

    private function github(): GitHubClient
    {
        return new class ($this) implements GitHubClient {
            public function __construct(private RepoSyncServiceTest $t)
            {
            }

            public function repo(string $owner, string $name): ?array
            {
                return $this->t->fakeRepo("$owner/$name");
            }

            public function commits(string $owner, string $name, ?string $since): array
            {
                return $this->t->fakeCommits("$owner/$name", $since);
            }
        };
    }

    /** @return array<string, mixed>|null */
    public function fakeRepo(string $key): ?array
    {
        $r = $this->repos[$key] ?? null;
        if ($r === false) {
            throw new RuntimeException('down');
        }
        return $r;
    }

    /** @return array{count: int, latest: ?string} */
    public function fakeCommits(string $key, ?string $since): array
    {
        $this->lastSince = $since ?? $this->lastSince;
        $dates = array_values(array_filter($this->commits[$key] ?? [], static fn (string $d) => $since === null || $d >= $since));
        return ['count' => count($dates), 'latest' => $dates[0] ?? null];
    }

    /** @return array<string, mixed> */
    private function user(string $email): array
    {
        $users = new UserRepository($this->pdo);
        return $users->findById($users->create($email, 'x', 'まお', 'campus'));
    }

    /** @return array<string, mixed> */
    private function project(array $owner, ?string $repo = 'https://github.com/mao/ofukuro'): array
    {
        $b = ['title' => 'Ofukuro', 'summary' => '家庭の味', 'deploy_url' => 'https://ofukuro.example.app', 'repo_url' => $repo ?? 'https://github.com/mao/none'];
        $p = (new ProjectService(new ProjectRepository($this->pdo), new Config([])))->create($owner, $b);
        if ($repo === null) {
            // GitHubを必須にする前に登録された、リポジトリのない作品
            $this->pdo->prepare('UPDATE projects SET repo_url = NULL, repo_owner = NULL, repo_name = NULL WHERE slug = ?')->execute([$p['slug']]);
        }
        return $p;
    }

    /** @return array<string, mixed> */
    private function row(array $p): array
    {
        return (new ProjectRepository($this->pdo))->findBySlug($p['slug']);
    }

    public function test公開リポジトリの最終コミット日と30日のコミット数を記録する(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->repos['mao/ofukuro'] = ['private' => false, 'default_branch' => 'main'];
        $this->commits['mao/ofukuro'] = ['2026-12-14T09:30:00Z', '2026-12-01T00:00:00Z', '2026-11-20T00:00:00Z'];

        $out = $this->service()->syncBySlug($p['slug'], $owner);

        self::assertSame('2026-11-16T00:00:00Z', $this->lastSince);
        self::assertTrue($out['is_public']);
        self::assertSame('main', $out['default_branch']);
        self::assertSame(3, $out['commits_last_30d']);
        self::assertSame('2026-12-14T09:30:00.000Z', $out['last_commit_at']);
        self::assertNull($out['error']);
        $row = $this->row($p);
        self::assertSame('2026-12-14 09:30:00.000', $row['last_commit_at']);
        self::assertSame('2026-12-16 00:00:00.000', $row['repo_synced_at']);
        $snap = (new RepoSnapshotRepository($this->pdo))->history((int)$p['id']);
        self::assertCount(1, $snap);
        self::assertSame(3, (int)$snap[0]['commits_last_30d']);
        self::assertSame(1, (int)$snap[0]['is_public']);
    }

    public function test30日コミットがなければ期間を付けずに最新のコミットを取る(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->repos['mao/ofukuro'] = ['private' => false, 'default_branch' => 'main'];

        $this->commits['mao/ofukuro'] = ['2026-09-01T00:00:00Z'];

        $out = $this->service()->syncBySlug($p['slug'], $owner);
        self::assertSame(0, $out['commits_last_30d']);
        self::assertSame('2026-09-01T00:00:00.000Z', $out['last_commit_at']);

        // 空のリポジトリには最終コミット日がない
        $this->commits = [];
        self::assertNull($this->service('2026-12-16 00:10:00')->syncBySlug($p['slug'], $owner)['last_commit_at']);
    }

    public function test取り直しは5分に1回まで(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->service()->syncBySlug($p['slug'], $owner);
        try {
            $this->service('2026-12-16 00:03:00')->syncBySlug($p['slug'], $owner);
            self::fail('続けて取り直せました');
        } catch (HttpException $e) {
            self::assertSame(429, $e->status);
        }
        self::assertNotNull($this->service('2026-12-16 00:10:00')->syncBySlug($p['slug'], $owner));
    }

    public function test非公開のリポジトリは登録できずGitHubにつながらなければ通す(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $service = new ProjectService(new ProjectRepository($this->pdo), new Config([]), $this->github());
        $b = ['title' => 'x', 'summary' => 's', 'deploy_url' => 'https://x.example.app', 'repo_url' => 'https://github.com/mao/secret'];
        foreach ([null, ['private' => true, 'default_branch' => 'main']] as $repo) {
            $this->repos['mao/secret'] = $repo;
            try {
                $service->create($owner, $b);
                self::fail('例外が出ませんでした');
            } catch (HttpException $e) {
                self::assertSame(['repo_url' => '公開リポジトリのみ登録できます'], $e->fields);
            }
        }
        $this->repos['mao/secret'] = false;
        $p = $service->create($owner, $b);
        // 変えていないrepo_urlは、あとで非公開になっていても編集を止めない
        $this->repos['mao/secret'] = null;
        self::assertSame('新しい名前', $service->update($p['slug'], $owner, ['title' => '新しい名前', 'repo_url' => $b['repo_url']])['title']);
    }

    public function testコミット数はLinkヘッダーの最後のページから読む(): void
    {
        $link = 'Link: <https://api.github.com/repositories/1/commits?per_page=1&page=2>; rel="next", <https://api.github.com/repositories/1/commits?per_page=1&page=234>; rel="last"';
        self::assertSame(234, HttpGitHubClient::lastPage(['HTTP/1.1 200 OK', $link]));
        self::assertNull(HttpGitHubClient::lastPage(['HTTP/1.1 200 OK']));
    }

    public function test非公開や通信失敗はエラーを記録し前の最終コミット日を残す(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->repos['mao/ofukuro'] = ['private' => false, 'default_branch' => 'main'];
        $this->commits['mao/ofukuro'] = ['2026-12-10T00:00:00Z'];
        $this->service()->syncBySlug($p['slug'], $owner);

        $this->repos['mao/ofukuro'] = ['private' => true, 'default_branch' => 'main'];
        $out = $this->service('2026-12-16 00:10:00')->syncBySlug($p['slug'], $owner);
        self::assertFalse($out['is_public']);
        self::assertNotNull($out['error']);

        $this->repos['mao/ofukuro'] = false;
        self::assertNotNull($this->service('2026-12-16 00:20:00')->syncBySlug($p['slug'], $owner)['error']);

        self::assertSame('2026-12-10 00:00:00.000', $this->row($p)['last_commit_at']);
        // 非公開は0、通信の失敗は分からないのでNULL
        $history = (new RepoSnapshotRepository($this->pdo))->history((int)$p['id']);
        self::assertSame([1, 0, null], array_column($history, 'is_public'));
        self::assertNotNull($history[2]['error']);
    }

    public function testメンバー以外は取り直せずリポジトリがなければ422(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $other = $this->user('b@stu.example.ac.jp');
        $p = $this->project($owner);
        try {
            $this->service()->syncBySlug($p['slug'], $other);
            self::fail();
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
        $noRepo = $this->project($owner, null);
        try {
            $this->service()->syncBySlug($noRepo['slug'], $owner);
            self::fail();
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
        }
    }

    public function test定期処理は1件失敗しても続ける(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $this->project($owner, 'https://github.com/mao/a');
        $this->project($owner, 'https://github.com/mao/b');
        $this->project($owner, null);
        $this->repos['mao/a'] = false;
        $this->repos['mao/b'] = ['private' => false, 'default_branch' => 'main'];

        self::assertSame(['ok' => 1, 'failed' => 1], $this->service()->syncAll());
    }
}
