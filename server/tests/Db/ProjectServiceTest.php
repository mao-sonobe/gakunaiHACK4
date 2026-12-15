<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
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
        $this->pdo->prepare('INSERT INTO tags (name, slug) VALUES (?, ?)')->execute([$name, $slug]);
        return (string)$this->pdo->lastInsertId();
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
        self::assertSame([$pub['slug']], array_column($this->service()->list([]), 'slug'));
    }

    public function test一覧はタグとキーワードで絞り込める(): void
    {
        $u = $this->user();
        $react = $this->tag('react', 'React');
        $this->tag('php', 'PHP');
        $this->service()->create($u, $this->body(['title' => 'alpha', 'tag_ids' => [$react]]));
        $this->service()->create($u, $this->body(['title' => 'beta', 'summary' => '100%の割引']));
        self::assertSame(['alpha'], array_column($this->service()->list(['tag' => 'react']), 'title'));
        self::assertSame([], array_column($this->service()->list(['tag' => 'react,php']), 'title'));
        self::assertSame(['beta'], array_column($this->service()->list(['q' => '100%']), 'title'));
        self::assertCount(2, $this->service()->list(['sort' => 'needs_review']));
        self::assertCount(2, $this->service()->list(['sort' => 'recently_updated']));
    }

    public function test更新はメンバーだけで送った項目だけ変わる(): void
    {
        $owner = $this->user();
        $p = $this->service()->create($owner, $this->body());
        $u = $this->service()->update($p['slug'], $owner, ['summary' => '新しい概要', 'deploy_url' => 'https://new.example.app']);
        self::assertSame('新しい概要', $u['summary']);
        self::assertSame('Ofukuro no Aji', $u['title']);
        self::assertSame(['https://ofukuro.example.app', 'https://new.example.app'], $u['origins']);

        try {
            $this->service()->update($p['slug'], $this->user('b@stu.example.ac.jp', 'ほか'), ['title' => 'x']);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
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
