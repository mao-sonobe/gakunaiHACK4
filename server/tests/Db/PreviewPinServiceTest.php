<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\WidgetRepository;
use Fbp\Service\PreviewPinService;
use Fbp\Support\Config;

/** プラットフォームの画面の中に表示した作品の上に貼る付箋 */
final class PreviewPinServiceTest extends ReviewTestCase
{
    private function pins(): PreviewPinService
    {
        return new PreviewPinService(new ReviewRepository($this->pdo), new WidgetRepository($this->pdo), new ProjectRepository($this->pdo),
            new Config(['limits' => ['pins_per_review' => 2, 'pin_comment_max' => 20]]));
    }

    /** @param array<string, mixed> $b */
    private function code(callable $fn): int
    {
        try {
            $fn();
        } catch (HttpException $e) {
            return $e->status;
        }
        return 0;
    }

    public function test自分の下書きに貼れて書く画面に位置が返る(): void
    {
        $this->project('a', [$this->user('Author')]);
        $me = $this->user('R');
        $draft = $this->service()->startDraft('a', $me);
        $id = (int)$draft['id'];
        $this->pins()->add($id, $me, ['comment' => ' 押しても変わらない ', 'page_path' => '/recipes?id=3#top', 'xy' => [120.4, 640], 'viewport' => [390, 844]]);
        $pins = $this->service()->show($id, $me)['pins'];
        self::assertCount(1, $pins);
        self::assertSame(['/recipes', '押しても変わらない', 'preview', [120, 640], [390, 844]],
            [$pins[0]['page_path'], $pins[0]['comment'], $pins[0]['source'], $pins[0]['xy'], $pins[0]['viewport']]);
        // クエリは保存しない
        self::assertSame('https://x.example/recipes', $this->pdo->query('SELECT page_url FROM review_pins')->fetchColumn());

        $this->pins()->delete($id, (int)$pins[0]['id'], $me);
        self::assertSame([], $this->service()->show($id, $me)['pins']);
    }

    public function test入力の誤りと上限と他人のレビューは断る(): void
    {
        $this->project('a', [$this->user('Author')]);
        $me = $this->user('R');
        $other = $this->user('O');
        $id = (int)$this->service()->startDraft('a', $me)['id'];
        $ok = ['comment' => 'x', 'page_path' => '/', 'xy' => [1, 1], 'viewport' => [100, 100]];
        foreach ([['comment' => ''], ['comment' => str_repeat('あ', 21)], ['page_path' => '//evil.example'], ['page_path' => 'login'],
            ['xy' => [1]], ['xy' => [-1, 1]], ['xy' => ['1', 1]], ['viewport' => [0, 100]]] as $bad) {
            self::assertSame(422, $this->code(fn () => $this->pins()->add($id, $me, $bad + $ok)), json_encode($bad));
        }
        self::assertSame(404, $this->code(fn () => $this->pins()->add($id, $other, $ok)));
        $this->pins()->add($id, $me, $ok);
        $this->pins()->add($id, $me, $ok + ['page_path' => '']);
        self::assertSame(422, $this->code(fn () => $this->pins()->add($id, $me, $ok)));
        $pinId = (int)$this->pdo->query('SELECT MIN(id) FROM review_pins')->fetchColumn();
        self::assertSame(404, $this->code(fn () => $this->pins()->delete($id, $pinId, $other)));
    }

    public function test提出したあとは付箋を変えない(): void
    {
        $this->project('a', [$this->user('Author')]);
        $me = $this->user('R');
        $id = (int)$this->review('a', $me);
        self::assertSame(409, $this->code(fn () => $this->pins()->add($id, $me, ['comment' => 'x', 'page_path' => '/', 'xy' => [1, 1], 'viewport' => [100, 100]])));
    }
}
