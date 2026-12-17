<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;

final class ReviewServiceTest extends ReviewTestCase
{
    public function test全解放方式は1件書けば今後の分も全部読める(): void
    {
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $b = $this->project('b', [$this->user('B')]);
        $r1 = $this->review($a, $this->user('R1'));
        self::assertSame([], $this->readable($a, $author));
        $this->review($b, $author);
        $r2 = $this->review($a, $this->user('R2'));
        self::assertSame([$r1, $r2], $this->readable($a, $author));
        self::assertSame('all_after_one', $this->service()->listForProject($a, $author)['meta']['unlock']['mode']);
    }

    public function test全解放方式で読めたレビューはクレジットがなくなっても読めたまま(): void
    {
        $author = $this->user('Author');
        $mate = $this->user('Mate');
        $a = $this->project('a', [$author, $mate]);
        $b = $this->project('b', [$this->user('B')]);
        $r1 = $this->review($a, $this->user('R1'));
        $credit = $this->review($b, $mate);
        $r2 = $this->review($a, $this->user('R2'));
        $this->pdo->prepare("UPDATE reviews SET status = 'hidden' WHERE id = ?")->execute([$credit]);
        $r3 = $this->review($a, $this->user('R3'));
        self::assertSame([$r1, $r2], $this->readable($a, $author));
        self::assertNotContains($r3, $this->readable($a, $author));
    }

    public function test同じ下書きを2回提出しても1回だけ処理する(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $id = (int)$this->review($a, $r);
        try {
            $this->service()->submit($id, $r);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(409, $e->status);
        }
        self::assertSame(1, (int)(new ProjectRepository($this->pdo))->findBySlug($a)['review_count']);
    }

    public function test提出後の編集が検証に落ちたら何も変わらない(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $id = (int)$this->review($a, $r);
        $before = $this->service()->show($id, $r);
        try {
            $this->service()->update($id, $r, ['one_fix' => '', 'free_text' => '追記']);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
        }
        self::assertSame($before, $this->service()->show($id, $r));
    }

    public function test書いている間に非公開になった作品には提出できない(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $draft = $this->service()->startDraft($a, $r);
        $this->service()->update((int)$draft['id'], $r, ['one_fix' => str_repeat('あ', 20), 'good_point' => '良い']);
        $this->pdo->exec("UPDATE projects SET visibility = 'private'");
        $this->expectExceptionMessage('この作品は今は公開されていないので、提出できません');
        $this->service()->submit((int)$draft['id'], $r);
    }

    public function test作者以外には件数とgood_pointの冒頭だけ(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $this->review($a, $this->user('R1'));
        $out = $this->service()->listForProject($a, $this->user('Visitor'));
        self::assertSame(1, $out['meta']['count']);
        self::assertSame(['id', 'submitted_at', 'good_point_teaser'], array_keys($out['data'][0]));
        self::assertSame(1, $this->service()->listForProject($a, null)['meta']['count']);
    }

    public function test運営のレビューは書いた時点で解放される(): void
    {
        $this->mode('one_for_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $admin = $this->review($a, $this->user('Admin', 'admin'));
        self::assertSame([$admin], $this->readable($a, $author));
    }

    public function test自分の作品にはレビューを書けない(): void
    {
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        try {
            $this->service()->startDraft($a, $author);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
    }

    public function test提出には1つ直すなら20字以上と良かった所か詰まった所が要る(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $svc = $this->service();
        $draft = $svc->startDraft($a, $r);
        $svc->update((int)$draft['id'], $r, ['one_fix' => '短い']);
        try {
            $svc->submit((int)$draft['id'], $r);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
            self::assertSame(['one_fix', 'stuck_point'], array_keys($e->fields));
        }
    }

    public function test下書きは同じ作品で1つにまとまり他人には見えない(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $first = $this->service()->startDraft($a, $r);
        self::assertSame($first['id'], $this->service()->startDraft($a, $r)['id']);
        $this->expectExceptionObject(HttpException::notFound());
        $this->service()->show((int)$first['id'], $this->user('Other'));
    }

    public function test提出すると作者全員に通知が届き件数が増える(): void
    {
        $a1 = $this->user('A1');
        $a2 = $this->user('A2');
        $a = $this->project('a', [$a1, $a2]);
        $this->review($a, $this->user('R'));
        self::assertSame(2, (int)$this->pdo->query("SELECT COUNT(*) FROM notifications WHERE type = 'review.received'")->fetchColumn());
        self::assertSame(1, (int)$this->pdo->query("SELECT review_count FROM projects WHERE slug = 'a'")->fetchColumn());
    }

    public function test提出から24時間を過ぎると編集できない(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $id = (int)$this->review($a, $r);
        $this->service()->update($id, $r, ['free_text' => '追記します']);
        $this->now = '2026-12-17 04:00:00';
        try {
            $this->service()->update($id, $r, ['free_text' => 'もう一度']);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(409, $e->status);
        }
    }
}
