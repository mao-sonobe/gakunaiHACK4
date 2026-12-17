<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Repository\ProjectRepository;

/** 画面（web/src/api/types.ts）が使う項目が、APIの返事にあること */
final class WebShapeTest extends ReviewTestCase
{
    public function testレビューを書く画面には作品の情報があり空の項目は空文字(): void
    {
        $this->project('a', [$this->user('Author')]);
        $d = $this->service()->startDraft('a', $this->user('R'));
        self::assertSame(['slug' => 'a', 'title' => 'A', 'deploy_url' => 'https://x.example', 'preview_device' => 'pc', 'thumbnail_url' => null], $d['project']);
        self::assertSame(['', '', '', ''], [$d['one_fix'], $d['stuck_point'], $d['good_point'], $d['free_text']]);
    }

    public function testレビューを待っている作品は自分の作品ともう書いた作品を除く(): void
    {
        $me = $this->user('Me');
        $this->project('mine', [$me]);
        $this->project('done', [$this->user('B')]);
        $this->project('todo', [$this->user('C')]);
        $this->review('done', $me);
        $repo = new ProjectRepository($this->pdo);
        self::assertSame(['todo'], array_column($repo->reviewTargets((int)$me['id'], 10), 'slug'));
        self::assertSame(['mine'], array_column($repo->forMember((int)$me['id']), 'slug'));
    }
}
