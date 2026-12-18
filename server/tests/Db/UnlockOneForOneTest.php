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
        // 3. 同じ人が作品Bにもう1件 → 同じ作品への2件目もクレジットになる → r1, r2
        $this->review($b, $a1, 'もう1件、別の場所についても書いておきます。ボタンが小さいです');
        self::assertSame([$r1, $r2], $this->readable($a, $a1));
        // 4. 別のメンバーが作品Cにレビュー → クレジットが1つ未使用で残る
        $this->review($c, $a2);
        $meta = $this->service()->listForProject($a, $a1)['meta']['unlock'];
        self::assertSame(1, $meta['available_credits']);
        self::assertSame(0, $meta['locked_count']);
        // 5. Aのメンバーが作品Dにレビュー → 未使用のクレジットが2つ
        $this->review($d, $a1);
        self::assertSame(2, $this->service()->listForProject($a, $a1)['meta']['unlock']['available_credits']);
        // 6. Aにr3が届く → 未使用のクレジットですぐ解放
        $r3 = $this->review($a, $outsider3);
        self::assertSame([$r1, $r2, $r3], $this->readable($a, $a2));
        self::assertSame(1, $this->service()->listForProject($a, $a1)['meta']['unlock']['available_credits']);
    }

    public function test未解放のレビューは本文を1字も返さず長さの目安だけ(): void
    {
        $this->mode('one_for_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $this->review($a, $this->user('R'), '登録ボタンを押したあと何も出ず、登録できたか分からない');
        $item = $this->service()->listForProject($a, $author)['data'][0];
        self::assertTrue($item['locked']);
        self::assertSame('short', $item['size']);
        self::assertArrayNotHasKey('teaser', $item);
        // 本文のどの部分も、返す値のどこにも入っていない
        self::assertStringNotContainsString('登録', json_encode($item, JSON_UNESCAPED_UNICODE));
        self::assertArrayNotHasKey('one_fix', $item);
        self::assertArrayNotHasKey('reviewer', $item);
        self::assertSame('ほかの作品にレビューを1件書くと、古い順にもう1件読めます。', $this->service()->listForProject($a, $author)['meta']['unlock']['next_action']);
    }

    public function test改善提案のプロンプトには読めるレビューだけが新しい順に入る(): void
    {
        $this->mode('one_for_one');
        $author = $this->user('Author');
        $a = $this->project('a', [$author]);
        $old = $this->review($a, $this->user('R1'), '古いほうのレビューで、登録ボタンの場所が分かりにくい');
        $this->review($a, $this->user('R2'), 'まだ読めないレビューの本文で、ここはプロンプトに入らない');
        // 作者がほかの作品に1件書くと、古い順に1件（$old）だけ読める
        $this->review($this->project('b', [$this->user('B')]), $author);

        $reviews = new \Fbp\Repository\ReviewRepository($this->pdo);
        $settings = new \Fbp\Repository\SettingsRepository($this->pdo);
        $unlock = new \Fbp\Service\UnlockService(new \Fbp\Repository\UnlockRepository($this->pdo), $settings);
        $presenter = new \Fbp\Service\ReviewPresenter($reviews, $unlock, new \Fbp\Repository\BehaviorRepository($this->pdo));
        $project = (new \Fbp\Repository\ProjectRepository($this->pdo))->findBySlug($a);
        $out = $presenter->forPrompt($project);

        self::assertSame([$old], array_column($out['reviews'], 'id'));
        self::assertSame(1, $out['locked_count']);
        $json = json_encode($out, JSON_UNESCAPED_UNICODE);
        self::assertStringNotContainsString('プロンプトに入らない', $json);
        // レビュアーの名前は入れない
        self::assertStringNotContainsString('R1', $json);
    }

    public function test付箋だけのレビューも未解放なら付箋のコメントを1字も返さない(): void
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
        self::assertSame('short', $item['size']);
        self::assertArrayNotHasKey('teaser', $item);
        self::assertSame(1, $item['pin_count']);
        self::assertStringNotContainsString('保存', json_encode($item, JSON_UNESCAPED_UNICODE));
        self::assertArrayNotHasKey('pins', $item);
    }
}
