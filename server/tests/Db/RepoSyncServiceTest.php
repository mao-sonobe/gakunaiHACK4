<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\GitHub\GitHubClient;
use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RepoSnapshotRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\ProjectService;
use Fbp\Service\RepoSyncService;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use RuntimeException;

final class RepoSyncServiceTest extends DbTestCase
{
    /** @var array<string, array<string, mixed>|null|false> false は通信失敗 */
    private array $repos = [];
    /** @var array<string, list<string>> */
    private array $commits = [];
    private ?string $lastSince = null;

    private function service(): RepoSyncService
    {
        $fake = new class ($this) implements GitHubClient {
            public function __construct(private RepoSyncServiceTest $t)
            {
            }

            public function repo(string $owner, string $name): ?array
            {
                return $this->t->fakeRepo("$owner/$name");
            }

            public function commitDatesSince(string $owner, string $name, string $since): array
            {
                return $this->t->fakeCommits("$owner/$name", $since);
            }
        };
        return new RepoSyncService(
            new ProjectRepository($this->pdo),
            new RepoSnapshotRepository($this->pdo),
            $fake,
            new Clock(new DateTimeImmutable('2026-12-16 00:00:00', new DateTimeZone('UTC'))),
        );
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

    /** @return list<string> */
    public function fakeCommits(string $key, string $since): array
    {
        $this->lastSince = $since;
        return $this->commits[$key] ?? [];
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
        $b = ['title' => 'Ofukuro', 'summary' => '家庭の味', 'deploy_url' => 'https://ofukuro.example.app'];
        if ($repo !== null) {
            $b['repo_url'] = $repo;
        }
        return (new ProjectService(new ProjectRepository($this->pdo), new Config([])))->create($owner, $b);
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
        $this->repos['mao/ofukuro'] = ['private' => false, 'default_branch' => 'main', 'pushed_at' => '2026-12-15T10:00:00Z'];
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
        $snap = $this->pdo->query('SELECT * FROM repo_snapshots')->fetchAll();
        self::assertCount(1, $snap);
        self::assertSame(3, (int)$snap[0]['commits_last_30d']);
        self::assertSame(1, (int)$snap[0]['is_public']);
    }

    public function test30日コミットがなければpushの日時を最終コミット日にする(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->repos['mao/ofukuro'] = ['private' => false, 'default_branch' => 'main', 'pushed_at' => '2026-09-01T00:00:00Z'];

        $out = $this->service()->syncBySlug($p['slug'], $owner);
        self::assertSame(0, $out['commits_last_30d']);
        self::assertSame('2026-09-01T00:00:00.000Z', $out['last_commit_at']);
    }

    public function test非公開や通信失敗はエラーを記録し前の最終コミット日を残す(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->repos['mao/ofukuro'] = ['private' => false, 'default_branch' => 'main', 'pushed_at' => '2026-12-10T00:00:00Z'];
        $this->service()->syncBySlug($p['slug'], $owner);

        $this->repos['mao/ofukuro'] = ['private' => true, 'default_branch' => 'main', 'pushed_at' => null];
        $out = $this->service()->syncBySlug($p['slug'], $owner);
        self::assertFalse($out['is_public']);
        self::assertNotNull($out['error']);

        $this->repos['mao/ofukuro'] = false;
        self::assertNotNull($this->service()->syncBySlug($p['slug'], $owner)['error']);

        self::assertSame('2026-12-10 00:00:00.000', $this->row($p)['last_commit_at']);
        $errors = $this->pdo->query('SELECT error FROM repo_snapshots WHERE error IS NOT NULL')->fetchAll();
        self::assertCount(2, $errors);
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
        $this->repos['mao/b'] = ['private' => false, 'default_branch' => 'main', 'pushed_at' => '2026-12-01T00:00:00Z'];

        self::assertSame(['ok' => 1, 'failed' => 1], $this->service()->syncAll());
    }
}
