<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\SeedRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\ProjectService;
use Fbp\Support\Config;

final class ProjectServiceTest extends DbTestCase
{
    private function service(): ProjectService
    {
        return new ProjectService(new ProjectRepository($this->pdo), new Config([]));
    }

    /** @return array<string, mixed> */
    private function user(string $email = 'a@stu.example.ac.jp', string $name = 'まお'): array
    {
        $users = new UserRepository($this->pdo);
        return $users->findById($users->create($email, 'x', $name, 'campus'));
    }

    private function tag(string $slug, string $name): string
    {
        (new SeedRepository($this->pdo))->tags([[$name, $slug, 'other']]);
        return (string)array_column((new ProjectRepository($this->pdo))->allTags(), 'id', 'slug')[$slug];
    }

    /** @return array<string, mixed> */
    private function body(array $over = []): array
    {
        return $over + [
            'title' => 'Ofukuro no Aji',
            'summary' => '家庭の味をレシピとして残すアプリ',
            'deploy_url' => 'https://ofukuro.example.app/start?x=1',
            'repo_url' => 'https://github.com/someone/ofukuro.git',
            'tag_ids' => [],
        ];
    }

    public function test登録するとslugとwidget_keyとオリジンができる(): void
    {
        $react = $this->tag('react', 'React');
        $p = $this->service()->create($this->user(), $this->body(['tag_ids' => [$react]]));
        self::assertSame('ofukuro-no-aji', $p['slug']);
        self::assertMatchesRegularExpression('/^[0-9a-f]{32}$/', $p['widget_key']);
        self::assertSame(['https://ofukuro.example.app'], $p['origins']);
        self::assertSame('owner', $p['my_role']);
        self::assertSame([['slug' => 'react', 'name' => 'React']], $p['tags']);
        self::assertSame('https://github.com/someone/ofukuro', $p['repo_url']);
        self::assertSame('まお', $p['members'][0]['display_name']);
    }

    public function test同じ名前でもslugは重ならず日本語名はランダムになる(): void
    {
        $u = $this->user();
        $a = $this->service()->create($u, $this->body());
        $b = $this->service()->create($u, $this->body());
        self::assertNotSame($a['slug'], $b['slug']);
        self::assertStringStartsWith('p-', $this->service()->create($u, $this->body(['title' => 'おふくろの味']))['slug']);
    }

    public function test入力の誤りは項目ごとに返す(): void
    {
        try {
            $this->service()->create($this->user(), $this->body(['title' => '', 'deploy_url' => 'http://x.example', 'repo_url' => 'https://gitlab.com/a/b', 'tag_ids' => ['999']]));
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
            self::assertSame(['title', 'deploy_url', 'repo_url', 'tag_ids'], array_keys($e->fields));
        }
    }

    public function testGitHubのリポジトリは必須で技術タグはなくてもよい(): void
    {
        try {
            $this->service()->create($this->user(), $this->body(['repo_url' => ' ']));
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(['repo_url' => 'GitHubのリポジトリのURLを入力してください'], $e->fields);
        }
        self::assertSame([], $this->service()->create($this->user('b@stu.example.ac.jp', 'ほか'), $this->body(['tag_ids' => []]))['tags']);
    }

    public function test非公開の作品はメンバー以外には見えずwidget_keyも出さない(): void
    {
        $owner = $this->user();
        $other = $this->user('b@stu.example.ac.jp', 'ほか');
        $pub = $this->service()->create($owner, $this->body());
        $priv = $this->service()->create($owner, $this->body(['title' => 'secret', 'visibility' => 'private']));

        $seen = $this->service()->detail($pub['slug'], $other);
        self::assertArrayNotHasKey('widget_key', $seen);
        self::assertNull($seen['my_role']);
        self::assertArrayNotHasKey('widget_key', $this->service()->detail($pub['slug'], null));

        try {
            $this->service()->detail($priv['slug'], $other);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
        self::assertSame([$pub['slug']], array_column($this->service()->page([])['items'], 'slug'));
    }

    public function test一覧はタグとキーワードで絞り込める(): void
    {
        $u = $this->user();
        $react = $this->tag('react', 'React');
        $this->tag('php', 'PHP');
        $this->service()->create($u, $this->body(['title' => 'alpha', 'tag_ids' => [$react]]));
        $this->service()->create($u, $this->body(['title' => 'beta', 'summary' => '100%の割引']));
        self::assertSame(['alpha'], array_column($this->service()->page(['tag' => 'react'])['items'], 'title'));
        self::assertSame([], array_column($this->service()->page(['tag' => 'react,php'])['items'], 'title'));
        self::assertSame(['beta'], array_column($this->service()->page(['q' => '100%'])['items'], 'title'));
        self::assertCount(2, $this->service()->page(['sort' => 'needs_review'])['items']);
        self::assertCount(2, $this->service()->page(['sort' => 'recently_updated'])['items']);
    }

    public function test更新はメンバーだけで送った項目だけ変わる(): void
    {
        $owner = $this->user();
        $p = $this->service()->create($owner, $this->body());
        $u = $this->service()->update($p['slug'], $owner, ['summary' => '新しい概要', 'deploy_url' => 'https://new.example.app']);
        self::assertSame('新しい概要', $u['summary']);
        self::assertSame('Ofukuro no Aji', $u['title']);
        // 前のオリジンは残さない
        self::assertSame(['https://new.example.app'], $u['origins']);

        try {
            $this->service()->update($p['slug'], $this->user('b@stu.example.ac.jp', 'ほか'), ['title' => 'x']);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
    }

    public function test一覧はどの並びでもカーソルで抜けなく重ならず進む(): void
    {
        $u = $this->user();
        foreach (['a', 'b', 'c', 'd', 'e'] as $title) {
            $this->service()->create($u, $this->body(['title' => $title]));
        }
        foreach (['new', 'needs_review', 'recently_updated', 'recommended'] as $sort) {
            $seen = [];
            $cursor = '';
            $pages = 0;
            do {
                $page = $this->service()->page(['sort' => $sort, 'limit' => '2', 'cursor' => $cursor]);
                $seen = [...$seen, ...array_column($page['items'], 'title')];
                $cursor = (string)$page['next_cursor'];
                $pages++;
            } while ($cursor !== '');
            self::assertSame(3, $pages, $sort);
            self::assertSame(['e', 'd', 'c', 'b', 'a'], $seen, $sort);
        }
        $this->expectExceptionMessage('cursorが正しくありません');
        $this->service()->page(['cursor' => 'xxxx']);
    }

    private function review(string $projectId, int $reviewerId, string $authorStatus = 'none'): void
    {
        $this->pdo->prepare("INSERT INTO reviews (project_id, reviewer_id, status, author_status, submitted_at) VALUES (?, ?, 'submitted', ?, NOW(3))")
            ->execute([$projectId, $reviewerId, $authorStatus]);
        $this->pdo->prepare('UPDATE projects SET review_count = review_count + 1 WHERE id = ?')->execute([$projectId]);
    }

    public function testおすすめ順はレビューなし直している作品ほかの順で理由を付ける(): void
    {
        $u = $this->user();
        $r = $this->user('r@stu.example.ac.jp', 'りか');
        $plain = $this->service()->create($u, $this->body(['title' => 'plain']));
        $fixing = $this->service()->create($u, $this->body(['title' => 'fixing']));
        $this->service()->create($u, $this->body(['title' => 'empty']));
        $this->review($plain['id'], (int)$r['id']);
        $this->review($fixing['id'], (int)$r['id'], 'planned');

        $items = $this->service()->page(['sort' => 'recommended'])['items'];
        self::assertSame(['empty', 'fixing', 'plain'], array_column($items, 'title'));
        self::assertSame(['no_reviews', 'improving', null], array_column($items, 'reason'));
    }

    public function test人で絞り込みアカウントを探し応援した作品を返す(): void
    {
        $mao = $this->user();
        $rika = $this->user('r@stu.example.ac.jp', 'りか');
        $this->user('s@stu.example.ac.jp', 'まおまお'); // 公開の作品がない人は出さない
        $a = $this->service()->create($mao, $this->body(['title' => 'a']));
        $this->service()->create($rika, $this->body(['title' => 'b']));
        $this->service()->create($mao, $this->body(['title' => 'hidden', 'visibility' => 'private']));

        $mine = $this->service()->page(['sort' => 'recommended', 'user' => (string)$mao['id']])['items'];
        self::assertSame(['a'], array_column($mine, 'title'));

        $found = $this->service()->searchAccounts('まお');
        self::assertSame([['id' => (string)$mao['id'], 'display_name' => 'まお', 'project_count' => 1]], $found);
        self::assertSame([], $this->service()->searchAccounts('  '));

        $this->review($a['id'], (int)$rika['id']);
        self::assertSame(['a'], array_column($this->service()->supported($rika), 'title'));
        self::assertSame([], $this->service()->supported($mao));
    }

    public function test画面のパスと重なるslugは使わない(): void
    {
        self::assertMatchesRegularExpression('/^new-[0-9a-f]{4}$/', $this->service()->create($this->user(), $this->body(['title' => 'New!']))['slug']);
    }

    public function test同じslugが重なったらnullを返す(): void
    {
        $repo = new ProjectRepository($this->pdo);
        $u = $this->user();
        $p = ['slug' => 'todo', 'title' => 'Todo', 'summary' => 's', 'description' => null, 'deploy_url' => 'https://a.example', 'repo_url' => null,
            'repo_owner' => null, 'repo_name' => null, 'origin_type' => 'other', 'origin_label' => null, 'visibility' => 'public', 'widget_key' => 'k1'];
        self::assertIsInt($repo->create($p, [], (int)$u['id'], 'https://a.example'));
        self::assertNull($repo->create(['widget_key' => 'k2'] + $p, [], (int)$u['id'], 'https://a.example'));
    }

    public function test一覧で絞り込めるタグの数には上限がある(): void
    {
        $this->expectException(HttpException::class);
        $this->service()->page(['tag' => implode(',', range(1, 11))]);
    }

    public function testオリジンの取り出し(): void
    {
        self::assertSame('https://a.example', ProjectService::originOf('https://A.example/path'));
        self::assertSame('https://a.example:8443', ProjectService::originOf('https://a.example:8443/'));
        self::assertSame('https://a.example', ProjectService::originOf('https://a.example:443'));
        self::assertNull(ProjectService::originOf('http://a.example'));
        self::assertNull(ProjectService::originOf('https://user@a.example'));
    }
}
