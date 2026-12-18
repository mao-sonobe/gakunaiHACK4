<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;

final class ReviewServiceTest extends ReviewTestCase
{
    public function test全解放方式は1件書けば今後の分も全部読める(): void
    {
        $this->mode('all_after_one');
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

    public function test提出後に文章の欄を空にしても付箋があれば保存できる(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $id = (int)$this->review($a, $r);
        $out = $this->service()->update($id, $r, ['one_fix' => '', 'is_anonymous' => true]);
        self::assertSame('', $out['one_fix']);
        self::assertTrue($out['is_anonymous']);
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

    public function test作者がまだ読めないレビューはだれにも中身を見せず件数だけ(): void
    {
        // 作者がログアウトしたり、別のアカウントを作ったりしても、書かずに自分の作品のレビューは読めない
        $this->mode('all_after_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $r1 = $this->user('R1');
        $this->review($a, $r1, '一覧の文字が小さくて読みにくい');
        foreach ([null, $this->user('AuthorSub', 'member', 'pending'), $this->user('Campus')] as $viewer) {
            $out = $this->service()->listForProject($a, $viewer);
            self::assertSame([], $out['data']);
            self::assertSame(['count' => 1, 'locked_count' => 1], $out['meta']);
            self::assertStringNotContainsString('読みにくい', json_encode($out, JSON_UNESCAPED_UNICODE));
        }
        // 書いた本人には、自分のレビューを見せる
        $own = $this->service()->listForProject($a, $r1);
        self::assertTrue($own['data'][0]['mine']);
        self::assertSame(0, $own['meta']['locked_count']);
    }

    public function test作者が読めるようになったレビューはログインしていない人にも見せ匿名は名前を出さない(): void
    {
        $this->mode('all_after_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $r1 = $this->user('R1');
        $first = (int)$this->review($a, $r1, '一覧の文字が小さくて読みにくい');
        $this->review($a, $this->user('R2'), '保存したあとに何も出ない');
        $this->pdo->prepare('UPDATE reviews SET is_anonymous = 1 WHERE id = ?')->execute([$first]);
        // 作者がほかの作品に1件書くと、全部読めるようになる
        $this->review($this->project('b', [$this->user('Other')]), $author);

        $out = $this->service()->listForProject($a, null);
        self::assertSame(['count' => 2, 'locked_count' => 0], $out['meta']);
        // 新しいものが上
        self::assertSame('保存したあとに何も出ない', $out['data'][0]['pins'][0]['comment']);
        self::assertSame('匿名', $out['data'][1]['reviewer']['display_name']);
        self::assertNull($out['data'][1]['reviewer']['id']);
        self::assertFalse($out['data'][1]['mine']);
        self::assertArrayNotHasKey('behavior', $out['data'][0]);
        self::assertArrayNotHasKey('author_status', $out['data'][0]);
        self::assertTrue($this->service()->listForProject($a, $r1)['data'][1]['mine']);
        // 作者は、作品ページでも解放のルールどおり（コメント欄の形にはしない）
        self::assertArrayHasKey('unlock', $this->service()->listForProject($a, $author)['meta']);
    }

    public function testコメント欄の写真は作者が読めるようになってから、ログインしていない人にも開ける(): void
    {
        $this->mode('all_after_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $id = (int)$this->review($a, $this->user('R'));
        $pinId = (int)$this->pdo->query("SELECT id FROM review_pins WHERE review_id = {$id}")->fetchColumn();
        $this->pdo->prepare('UPDATE review_pins SET screenshot_path = ? WHERE id = ?')->execute(['pins/x.jpg', $pinId]);
        $code = function () use ($pinId): int {
            try {
                $this->service()->pinScreenshotPath($pinId, null);
                return 200;
            } catch (HttpException $e) {
                return $e->status;
            }
        };
        self::assertSame(404, $code());
        $this->review($this->project('b', [$this->user('Other')]), $author);
        self::assertSame(200, $code());
    }

    public function test運営のレビューもほかと同じくモザイクで届く(): void
    {
        $this->mode('one_for_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $this->review($a, $this->user('Admin', 'admin'));
        self::assertSame([], $this->readable($a, $author));
    }

    public function test対象外の権限を設定すればその人のレビューは書いた時点で解放される(): void
    {
        $this->mode('one_for_one');
        $this->pdo->prepare('REPLACE INTO settings (`key`, value) VALUES (?, ?)')->execute(['unlock.exempt_roles', json_encode(['admin'])]);
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $admin = $this->review($a, $this->user('Admin', 'admin'));
        self::assertSame([$admin], $this->readable($a, $author));
    }

    public function testマイグレーションで今のルールでは読めないはずのレビューをモザイクに戻す(): void
    {
        $this->mode('one_for_one');
        $this->pdo->prepare('REPLACE INTO settings (`key`, value) VALUES (?, ?)')->execute(['unlock.exempt_roles', json_encode(['admin'])]);
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $b = $this->project('b', [$this->user('B')]);
        $exempt = $this->review($a, $this->user('Admin', 'admin'));
        $early = $this->review($a, $this->user('R1'));
        // 届いたあとに書いた分で解放されたもの（残す）
        $this->review($b, $author);
        // 届く前に書いた分で解放されたもの（前のルールで、ためていたクレジットで解放された）
        $credit = $this->review($this->project('c', [$this->user('C')]), $author);
        $late = $this->review($a, $this->user('R2'));
        $this->pdo->prepare("INSERT INTO review_unlocks (review_id, project_id, reason, credit_review_id) VALUES (?, (SELECT id FROM projects WHERE slug = ?), 'credit', ?)")
            ->execute([$late, $a, $credit]);
        self::assertSame([$exempt, $early, $late], $this->readable($a, $author));

        $this->pdo->exec((string)file_get_contents(__DIR__ . '/../../migrations/0019_unlock_no_exempt.sql'));
        self::assertSame([$early], $this->readable($a, $author));
        self::assertSame('[]', $this->pdo->query("SELECT value FROM settings WHERE `key` = 'unlock.exempt_roles'")->fetchColumn());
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

    public function test提出には付箋が1枚以上要り文章の欄は要らない(): void
    {
        $a = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        $svc = $this->service();
        $draft = $svc->startDraft($a, $r);
        try {
            $svc->submit((int)$draft['id'], $r);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
            self::assertSame(['pins'], array_keys($e->fields));
        }
        $this->pin((int)$draft['id']);
        self::assertSame('submitted', $svc->submit((int)$draft['id'], $r)['status']);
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
