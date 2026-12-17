<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

/** docs/08_business_rules.mdの1.7の表をそのままテストにする（1対1方式） */
final class UnlockOneForOneTest extends ReviewTestCase
{
    public function test設計書の17の表どおりに解放される(): void
    {
        $this->mode('one_for_one');
        $a1 = $this->user('A1');
        $a2 = $this->user('A2');
        $outsider = $this->user('Outsider');
        $outsider2 = $this->user('Outsider2');
        $outsider3 = $this->user('Outsider3');
        $a = $this->project('a', [$a1, $a2]);
        $b = $this->project('b', [$this->user('B')]);
        $c = $this->project('c', [$this->user('C')]);
        $d = $this->project('d', [$this->user('D')]);

        // 1. Aにr1、r2が届く → 読めるものなし
        $r1 = $this->review($a, $outsider);
        $r2 = $this->review($a, $outsider2);
        self::assertSame([], $this->readable($a, $a1));
        // 2. Aのメンバーが作品Bにレビュー → r1
        $this->review($b, $a1);
        self::assertSame([$r1], $this->readable($a, $a1));
        // 3. 同じ人が作品Bにもう1件 → クレジットは増えない
        $this->review($b, $a1, 'もう1件、別の場所についても書いておきます。ボタンが小さいです');
        self::assertSame([$r1], $this->readable($a, $a1));
        // 4. 別のメンバーが作品Cにレビュー → r1, r2
        $this->review($c, $a2);
        self::assertSame([$r1, $r2], $this->readable($a, $a1));
        // 5. Aのメンバーが作品Dにレビュー → クレジットが1つ未使用で残る
        $this->review($d, $a1);
        $meta = $this->service()->listForProject($a, $a1)['meta']['unlock'];
        self::assertSame(1, $meta['available_credits']);
        self::assertSame(0, $meta['locked_count']);
        // 6. Aにr3が届く → 未使用のクレジットですぐ解放
        $r3 = $this->review($a, $outsider3);
        self::assertSame([$r1, $r2, $r3], $this->readable($a, $a2));
        self::assertSame(0, $this->service()->listForProject($a, $a1)['meta']['unlock']['available_credits']);
    }

    public function test未解放のレビューは本文を返さずぼかし用の冒頭だけ(): void
    {
        $this->mode('one_for_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $this->review($a, $this->user('R'), '登録ボタンを押したあと何も出ず、登録できたか分からない');
        $item = $this->service()->listForProject($a, $author)['data'][0];
        self::assertTrue($item['locked']);
        self::assertSame('登録ボタンを押したあと何も出ず、登録でき…', $item['teaser']);
        self::assertArrayNotHasKey('one_fix', $item);
        self::assertArrayNotHasKey('reviewer', $item);
        self::assertSame('まだレビューしていない作品に1件書くと、古い順にもう1件読めます。', $this->service()->listForProject($a, $author)['meta']['unlock']['next_action']);
    }

    public function test付箋だけのレビューは1枚目の付箋の冒頭をぼかして出す(): void
    {
        $this->mode('one_for_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $r = $this->user('R');
        $svc = $this->service();
        $draft = $svc->startDraft($a, $r);
        $this->pin((int)$draft['id'], '保存ボタンを押したあと、保存できたか分かりませんでした');
        $svc->submit((int)$draft['id'], $r);
        $item = $svc->listForProject($a, $author)['data'][0];
        self::assertTrue($item['locked']);
        self::assertSame('保存ボタンを押したあと、保存できたか分か…', $item['teaser']);
        self::assertArrayNotHasKey('pins', $item);
    }
}
