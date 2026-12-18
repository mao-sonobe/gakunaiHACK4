<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Repository\BehaviorRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\ReviewRepository;
use Fbp\Repository\WidgetRepository;
use Fbp\Service\BehaviorService;
use Fbp\Service\RateLimiter;
use Fbp\Service\WidgetService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class WidgetServiceTest extends ReviewTestCase
{
    private const ORIGIN = 'https://ofukuro.example';
    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir() . '/fbp-test-' . bin2hex(random_bytes(4));
    }

    /** @param array<string, int> $limits */
    private function widget(array $limits = []): WidgetService
    {
        $clock = new Clock(new DateTimeImmutable($this->now));
        return new WidgetService(
            new WidgetRepository($this->pdo),
            new ReviewRepository($this->pdo),
            new ProjectRepository($this->pdo),
            $this->service(),
            new RateLimiter(new RateLimitRepository($this->pdo), $clock),
            new Config(['app' => ['url' => 'https://fbp.example'], 'limits' => $limits]),
            $clock,
            $this->dir,
            new BehaviorService(new BehaviorRepository($this->pdo), new Config([]), $clock),
        );
    }

    /** 作品（オリジン登録つき）とレビュアーとトークン @return array{0: string, 1: array<string, mixed>, 2: string, 3: string} */
    private function setUpReview(): array
    {
        $slug = $this->project('a', [$this->user('Author')]);
        $this->pdo->prepare("INSERT INTO project_origins (project_id, origin) SELECT id, ? FROM projects WHERE slug = 'a'")->execute([self::ORIGIN]);
        $key = (string)$this->pdo->query("SELECT widget_key FROM projects WHERE slug = 'a'")->fetchColumn();
        $reviewer = $this->user('R');
        $s = $this->widget()->startReviewSession($slug, $reviewer);
        parse_str((string)parse_url($s['open_url'], PHP_URL_QUERY), $q);
        return [$key, $reviewer, $s['review_id'], (string)$q['fbp_t']];
    }

    /** @return array<string, mixed> */
    private function pinBody(string $key, string $token, string $reviewId, array $over = []): array
    {
        return $over + ['widget_key' => $key, 'review_token' => $token, 'review_id' => $reviewId,
            'page_url' => self::ORIGIN . '/register?q=secret#x', 'selector' => 'form > button', 'el_ratio' => [0.4, 0.6],
            'page_xy' => [120, 640], 'viewport' => [390, 844], 'scroll_xy' => [0, 300], 'comment' => 'ここを押しても反応がない'];
    }

    public function testトークンで開くとレビューバーの情報が返り期限が3時間に延びる(): void
    {
        [$key, , $reviewId, $token] = $this->setUpReview();
        $out = $this->widget()->session(['widget_key' => $key, 'review_token' => $token], self::ORIGIN);
        self::assertSame($reviewId, $out['review']['id']);
        self::assertSame('https://fbp.example/reviews/' . $reviewId . '/edit', $out['review']['return_url']);
        self::assertSame('2026-12-16 06:00:00.000', $this->pdo->query('SELECT expires_at FROM review_sessions')->fetchColumn());
        self::assertNotNull($this->pdo->query("SELECT widget_connected_at FROM projects WHERE slug = 'a'")->fetchColumn());
        self::assertSame(1, (int)$this->pdo->query("SELECT via_widget FROM reviews WHERE id = {$reviewId}")->fetchColumn());
    }

    public function test登録されていないオリジンと違うキーは403で期限切れのトークンはレビューなし(): void
    {
        [$key, , , $token] = $this->setUpReview();
        foreach ([[$key, 'https://evil.example'], ['wrong', self::ORIGIN]] as [$k, $o]) {
            try {
                $this->widget()->session(['widget_key' => $k, 'review_token' => $token], $o);
                self::fail('例外が出ませんでした');
            } catch (HttpException $e) {
                self::assertSame(403, $e->status);
            }
        }
        $this->now = '2026-12-16 03:16:00';
        self::assertNull($this->widget()->session(['widget_key' => $key, 'review_token' => $token], self::ORIGIN)['review']);
    }

    public function test付箋を保存するとクエリを落としスクロール位置も残す(): void
    {
        [$key, , $reviewId, $token] = $this->setUpReview();
        $id = $this->widget()->createPin($this->pinBody($key, $token, $reviewId), self::ORIGIN)['id'];
        $pin = $this->pdo->query("SELECT * FROM review_pins WHERE id = {$id}")->fetch();
        self::assertSame(self::ORIGIN . '/register', $pin['page_url']);
        self::assertSame('/register', $pin['page_path']);
        self::assertSame(300, (int)$pin['scroll_y']);
        self::assertSame(1, (int)$pin['sort_order']);
    }

    public function test付箋はトークンのレビューにだけ貼れて空のコメントは422(): void
    {
        [$key, , $reviewId, $token] = $this->setUpReview();
        try {
            $this->widget()->createPin($this->pinBody($key, $token, (string)((int)$reviewId + 99)), self::ORIGIN);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
        try {
            $this->widget()->createPin($this->pinBody($key, $token, $reviewId, ['comment' => ' ']), self::ORIGIN);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
        }
    }

    public function test付箋は上限までで消したあとも順番は重ならない(): void
    {
        [$key, , $reviewId, $token] = $this->setUpReview();
        $add = fn () => (int)$this->widget(['pins_per_review' => 2])->createPin($this->pinBody($key, $token, $reviewId), self::ORIGIN)['id'];
        $first = $add();
        $second = $add();
        try {
            $add();
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
        }
        $this->widget()->deletePin($first, ['widget_key' => $key, 'review_token' => $token], self::ORIGIN);
        $third = $add();
        $repo = new WidgetRepository($this->pdo);
        self::assertSame([2, 3], [(int)$repo->findPin($second)['sort_order'], (int)$repo->findPin($third)['sort_order']]);
    }

    public function test縦横が大きすぎる画像は開かずに断る(): void
    {
        [$key, , $reviewId, $token] = $this->setUpReview();
        $id = (int)$this->widget()->createPin($this->pinBody($key, $token, $reviewId), self::ORIGIN)['id'];
        $tmp = tempnam(sys_get_temp_dir(), 'shot');
        imagejpeg(imagecreatetruecolor(200, 100), $tmp);
        $this->expectExceptionObject(HttpException::validation(['image' => '画像の縦横が大きすぎます']));
        $this->widget(['screenshot_max_pixels' => 10000])->saveScreenshot($id, ['widget_key' => $key, 'review_token' => $token], ['error' => UPLOAD_ERR_OK, 'size' => filesize($tmp), 'tmp_name' => $tmp], self::ORIGIN);
    }

    public function testハッシュの中に疑問符がある作品でも開くURLが正しい(): void
    {
        $slug = $this->project('a', [$this->user('Author')]);
        $r = $this->user('R');
        foreach (['https://x.app/#/home?tab=1' => '#^https://x\.app/\?fbp_t=[0-9a-f]{64}\#/home\?tab=1$#', 'https://x.app/?a=1' => '#^https://x\.app/\?a=1&fbp_t=[0-9a-f]{64}$#'] as $url => $pattern) {
            $this->pdo->prepare('UPDATE projects SET deploy_url = ?')->execute([$url]);
            self::assertMatchesRegularExpression($pattern, $this->widget()->startReviewSession($slug, $r)['open_url']);
        }
    }

    public function testスクリーンショットはJPEGだけ受け取り幅1280pxに縮めて保存し直す(): void
    {
        [$key, , $reviewId, $token] = $this->setUpReview();
        $id = (int)$this->widget()->createPin($this->pinBody($key, $token, $reviewId), self::ORIGIN)['id'];
        $tmp = tempnam(sys_get_temp_dir(), 'shot');
        imagejpeg(imagecreatetruecolor(2000, 1000), $tmp);
        $this->widget()->saveScreenshot($id, ['widget_key' => $key, 'review_token' => $token], ['error' => UPLOAD_ERR_OK, 'size' => filesize($tmp), 'tmp_name' => $tmp], self::ORIGIN);
        [$w, $h] = getimagesize($this->dir . '/pins/' . $id . '.jpg');
        self::assertSame([1280, 640], [$w, $h]);
        self::assertSame('pins/' . $id . '.jpg', $this->pdo->query("SELECT screenshot_path FROM review_pins WHERE id = {$id}")->fetchColumn());

        file_put_contents($tmp, '<?php echo 1;');
        $this->expectExceptionObject(HttpException::validation(['image' => 'JPEGの画像ではありません']));
        $this->widget()->saveScreenshot($id, ['widget_key' => $key, 'review_token' => $token], ['error' => UPLOAD_ERR_OK, 'size' => 13, 'tmp_name' => $tmp], self::ORIGIN);
    }

    public function test付箋の画像は書いた人と、作者が読めるようになってからはだれでも見られる(): void
    {
        [$key, $reviewer, $reviewId, $token] = $this->setUpReview();
        $pinId = (int)$this->widget()->createPin($this->pinBody($key, $token, $reviewId), self::ORIGIN)['id'];
        $this->pdo->exec("UPDATE review_pins SET screenshot_path = 'pins/{$pinId}.jpg' WHERE id = {$pinId}");
        $author = $this->pdo->query("SELECT u.* FROM users u WHERE display_name = 'Author'")->fetch();
        self::assertSame("pins/{$pinId}.jpg", $this->service()->pinScreenshotPath($pinId, $reviewer));
        $svc = $this->service();
        $svc->update((int)$reviewId, $reviewer, ['one_fix' => '登録ボタンを押したあと何も出ず、登録できたか分からない', 'good_point' => '見た目']);
        $svc->submit((int)$reviewId, $reviewer);
        // 作者が読めるようになるまでは、作者も、ほかの人も、ログインしていない人も見られない（作者の別アカウントやログアウトの抜け道を塞ぐ）
        foreach ([$author, null, $this->user('Stranger'), $this->user('Pending', 'member', 'pending')] as $u) {
            try {
                $this->service()->pinScreenshotPath($pinId, $u);
                self::fail('例外が出ませんでした');
            } catch (HttpException $e) {
                self::assertSame(404, $e->status);
            }
        }
        // 作者が他の作品に1件書くと（全解放方式）、作者も、作品ページの「みんなのレビュー」を見る人も見られる
        $this->review($this->project('b', [$this->user('B')]), $author);
        self::assertSame("pins/{$pinId}.jpg", $this->service()->pinScreenshotPath($pinId, null));
        self::assertSame("pins/{$pinId}.jpg", $this->service()->pinScreenshotPath($pinId, $author));
    }

    public function testスクリプトのない作品にも上から付箋を貼れて自分の下書きだけ変えられる(): void
    {
        $slug = $this->project('b', [$this->user('Author')]);
        $this->pdo->exec("UPDATE projects SET deploy_url = 'https://b.example/app?token=secret#top' WHERE slug = 'b'");
        $reviewer = $this->user('R');
        $reviewId = (int)$this->service()->startDraft($slug, $reviewer)['id'];
        $body = ['comment' => '文字が小さい', 'page_xy' => [120, 80], 'viewport' => [390, 700], 'page_url' => 'https://evil.example/', 'selector' => '#x'];
        $pinId = (int)$this->widget()->createOverlayPin($reviewId, $reviewer, $body)['id'];
        $review = $this->service()->show($reviewId, $reviewer);
        self::assertTrue($review['via_widget']);
        self::assertSame('/app', $review['pins'][0]['page_path']);
        self::assertSame([120, 80, 390, 700], [$review['pins'][0]['page_x'], $review['pins'][0]['page_y'], $review['pins'][0]['viewport_w'], $review['pins'][0]['viewport_h']]);
        self::assertSame('https://b.example/app', $this->pdo->query('SELECT page_url FROM review_pins')->fetchColumn());

        $other = $this->user('Other');
        foreach ([fn () => $this->widget()->createOverlayPin($reviewId, $other, $body), fn () => $this->widget()->deleteOwnPin($reviewId, $pinId, $other),
            fn () => $this->widget()->saveOwnScreenshot($reviewId, $pinId, $other, null)] as $fn) {
            $this->assertStatus(404, $fn);
        }
        // ほかのレビューの付箋は、自分の下書きを通しても触れない
        $otherReview = (int)$this->service()->startDraft($slug, $other)['id'];
        $this->assertStatus(404, fn () => $this->widget()->deleteOwnPin($otherReview, $pinId, $other));

        // 並べ替え。足りない、余分、他人のときは変えない
        self::assertSame(24, $review['rules']['edit_hours']);
        $second = (int)$this->widget()->createOverlayPin($reviewId, $reviewer, $body)['id'];
        $this->widget()->reorderPins($reviewId, $reviewer, ['ids' => [(string)$second, (string)$pinId]]);
        self::assertSame([(string)$second, (string)$pinId], array_column($this->service()->show($reviewId, $reviewer)['pins'], 'id'));
        foreach ([[$second], [$second, $second], [$second, $pinId, 999999], []] as $ids) {
            $this->assertStatus(409, fn () => $this->widget()->reorderPins($reviewId, $reviewer, ['ids' => $ids]));
        }
        $this->assertStatus(404, fn () => $this->widget()->reorderPins($reviewId, $other, ['ids' => [$second, $pinId]]));
        // 送る前なら、付箋の文を直せる。場所はそのまま。空や他人のときは変えない
        $this->widget()->updateOwnPin($reviewId, $second, $reviewer, ['comment' => ' 文字が読みにくい ']);
        $edited = $this->service()->show($reviewId, $reviewer)['pins'][0];
        self::assertSame('文字が読みにくい', $edited['comment']);
        self::assertSame(120, (int)$edited['page_x']);
        $this->assertStatus(422, fn () => $this->widget()->updateOwnPin($reviewId, $second, $reviewer, ['comment' => '  ']));
        $this->assertStatus(422, fn () => $this->widget()->updateOwnPin($reviewId, $second, $reviewer, ['comment' => ['x']]));
        $this->assertStatus(404, fn () => $this->widget()->updateOwnPin($reviewId, $second, $other, ['comment' => 'x']));
        $this->assertStatus(404, fn () => $this->widget()->updateOwnPin($otherReview, $second, $other, ['comment' => 'x']));
        $this->widget()->deleteOwnPin($reviewId, $second, $reviewer);

        $this->widget()->deleteOwnPin($reviewId, $pinId, $reviewer);
        self::assertSame([], $this->service()->show($reviewId, $reviewer)['pins']);
        $this->pdo->exec("UPDATE reviews SET status = 'submitted' WHERE id = {$reviewId}");
        $this->assertStatus(409, fn () => $this->widget()->createOverlayPin($reviewId, $reviewer, $body));
        // 送ったあとは、文も直せない（下書きかを先に確かめる）
        $this->assertStatus(409, fn () => $this->widget()->updateOwnPin($reviewId, $pinId, $reviewer, ['comment' => 'x']));
    }

    public function test上から貼る付箋はレビュアーが書いた画面を作品のホストにつないで残す(): void
    {
        $slug = $this->project('c', [$this->user('Author')]);
        $this->pdo->exec("UPDATE projects SET deploy_url = 'https://c.example:8443/app?token=secret' WHERE slug = 'c'");
        $reviewer = $this->user('R');
        $reviewId = (int)$this->service()->startDraft($slug, $reviewer)['id'];
        $body = ['comment' => 'ボタンが小さい', 'page_xy' => [10, 20], 'viewport' => [390, 844]];

        $this->widget()->createOverlayPin($reviewId, $reviewer, $body + ['page_path' => ' /recipes/3?q=secret#top ']);
        // 空のときは、登録してある作品のURL（クエリは落とす）
        $this->widget()->createOverlayPin($reviewId, $reviewer, $body + ['page_path' => '']);
        $pins = $this->service()->show($reviewId, $reviewer)['pins'];
        self::assertSame(['/recipes/3', '/app'], array_column($pins, 'page_path'));
        self::assertSame(
            ['https://c.example:8443/recipes/3', 'https://c.example:8443/app'],
            $this->pdo->query("SELECT page_url FROM review_pins WHERE review_id = {$reviewId} ORDER BY sort_order")->fetchAll(\PDO::FETCH_COLUMN)
        );

        // ほかのサイトや、/で始まらないパスは受け付けない
        foreach (['recipes', '//evil.example/x', 'https://evil.example/', "/a\nb", '/a b', '/' . str_repeat('a', 500), ['/x']] as $bad) {
            try {
                $this->widget()->createOverlayPin($reviewId, $reviewer, $body + ['page_path' => $bad]);
                self::fail('通るはずのない画面が通りました：' . json_encode($bad));
            } catch (HttpException $e) {
                self::assertSame(422, $e->status);
                self::assertArrayHasKey('page_path', $e->fields);
            }
        }
        self::assertCount(2, $this->service()->show($reviewId, $reviewer)['pins']);
    }

    private function assertStatus(int $status, callable $fn): void
    {
        try {
            $fn();
            self::fail("{$status}になるはずの操作が通りました");
        } catch (HttpException $e) {
            self::assertSame($status, $e->status);
        }
    }
}
