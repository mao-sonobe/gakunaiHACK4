<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\External\ClaudeClient;
use Fbp\Repository\AiUsageRepository;
use Fbp\Repository\PinInsightRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\PinInsight\PinInsightService;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Tests\Unit\External\FakeTransport;

/** 付箋の写真から画面を読み取る（docs/07_ai.mdの10章） */
final class PinInsightTest extends ReviewTestCase
{
    private string $uploads;

    protected function setUp(): void
    {
        parent::setUp();
        $this->uploads = sys_get_temp_dir() . '/fbp-pin-insight-' . bin2hex(random_bytes(4));
        mkdir($this->uploads . '/pins', 0775, true);
        $this->reviewConfig = ['ai' => ['api_key' => 'test-key', 'pin_insight' => ['enabled' => true]]];
        (new SettingsRepository($this->pdo))->set('pin_insight.model', 'claude-haiku-5-5');
    }

    /** 写真つきの付箋を1枚貼って提出する。付箋のidを返す @param array<string, mixed> $user */
    private function submitWithShot(string $slug, array $user, bool $withShot = true): int
    {
        $svc = $this->service();
        $draft = $svc->startDraft($slug, $user);
        $this->pdo->prepare("INSERT INTO review_pins (review_id, page_url, page_path, selector, page_x, page_y, viewport_w, viewport_h, comment)
            VALUES (?, 'https://x.example/', '/', '', 50, 100, 200, 400, 'ボタンが小さい')")->execute([$draft['id']]);
        $pinId = (int)$this->pdo->lastInsertId();
        if ($withShot) {
            $img = imagecreatetruecolor(200, 400);
            imagejpeg($img, $this->uploads . "/pins/{$pinId}.jpg");
            $this->pdo->prepare('UPDATE review_pins SET screenshot_path = ? WHERE id = ?')->execute(["pins/{$pinId}.jpg", $pinId]);
        }
        $svc->submit((int)$draft['id'], $user);
        return $pinId;
    }

    private function runner(FakeTransport $t): PinInsightService
    {
        $config = new Config(['ai' => ['pin_insight' => ['enabled' => true], 'monthly_budget_usd' => 20]]);
        return new PinInsightService(
            new PinInsightRepository($this->pdo),
            new SettingsRepository($this->pdo),
            $config,
            new Clock(new DateTimeImmutable($this->now)),
            $this->uploads,
            new ClaudeClient($t, 'test-key', 16000, 180, true),
            null,
        );
    }

    private function ok(): array
    {
        return FakeTransport::ok(json_encode([
            'screen' => 'ログイン画面', 'screen_is_known' => false, 'element' => 'ログインボタン',
            'request' => 'ボタンを大きくしてほしい', 'category' => 'usability', 'confidence' => 'high',
        ], JSON_UNESCAPED_UNICODE), 1500, 120);
    }

    public function test提出すると写真のある付箋だけを待ち行列に入れる(): void
    {
        $owner = $this->user('Owner');
        $slug = $this->project('p1', [$owner]);
        $withShot = $this->submitWithShot($slug, $this->user('Rev1'));
        $noShot = $this->submitWithShot($slug, $this->user('Rev2'), false);
        $repo = new PinInsightRepository($this->pdo);
        self::assertSame('queued', $repo->find($withShot)['status'] ?? null);
        self::assertNull($repo->find($noShot));
    }

    public function test使わない設定のときは待ち行列に入れない(): void
    {
        $this->reviewConfig = ['ai' => ['api_key' => 'test-key', 'pin_insight' => ['enabled' => false]]];
        $slug = $this->project('p1', [$this->user('Owner')]);
        $pin = $this->submitWithShot($slug, $this->user('Rev1'));
        self::assertNull((new PinInsightRepository($this->pdo))->find($pin));
    }

    public function test読み取って保存し写真と赤い丸を送り任せ直しは頼まない(): void
    {
        $slug = $this->project('p1', [$this->user('Owner')]);
        $pin = $this->submitWithShot($slug, $this->user('Rev1'));
        $t = new FakeTransport([$this->ok()]);
        self::assertSame('done=1', $this->runner($t)->run());

        $row = (new PinInsightRepository($this->pdo))->find($pin);
        self::assertSame('done', $row['status']);
        self::assertSame('ログイン画面', $row['screen']);
        self::assertSame('ログインボタン', $row['element_key']);
        self::assertSame(1500, (int)$row['input_tokens']);

        $body = $t->requests[0]['body'];
        self::assertSame('claude-haiku-5-5', $body['model']);
        self::assertSame('image', $body['messages'][0]['content'][0]['type']);
        self::assertStringContainsString('左から25%、上から25%', $body['messages'][0]['content'][1]['text']);
        self::assertSame('json_schema', $body['output_config']['format']['type']);
        self::assertArrayNotHasKey('fallbacks', $body);
        // 2回目は読み取るものがない
        self::assertSame('done=0', $this->runner(new FakeTransport([]))->run());
    }

    public function test出力の形が合わなければ失敗にしてトークンは数える(): void
    {
        $slug = $this->project('p1', [$this->user('Owner')]);
        $pin = $this->submitWithShot($slug, $this->user('Rev1'));
        $this->runner(new FakeTransport([FakeTransport::ok('分かりません', 900, 10)]))->run();
        $row = (new PinInsightRepository($this->pdo))->find($pin);
        self::assertSame('failed', $row['status']);
        $tokens = (new AiUsageRepository($this->pdo))->tokensByModel('2000-01-01', '2100-01-01');
        self::assertSame(900, array_sum(array_column($tokens, 'input_tokens')));
    }

    public function test読み取りの結果は作者が読めるレビューの付箋にだけ返す(): void
    {
        $this->mode('one_for_one');
        $owner = $this->user('Owner');
        $slug = $this->project('p1', [$owner]);
        $this->submitWithShot($slug, $this->user('Rev1'));
        $this->runner(new FakeTransport([$this->ok()]))->run();

        // 作者はまだ1件も書いていないので読めない。読み取りの結果も返さない
        $locked = $this->service()->listForProject($slug, $owner)['data'][0];
        self::assertTrue($locked['locked']);
        self::assertStringNotContainsString('ログイン', json_encode($locked, JSON_UNESCAPED_UNICODE));

        // 作者がほかの作品に1件書くと読める
        $other = $this->project('p2', [$this->user('Other')]);
        $this->review($other, $owner);
        $open = $this->service()->listForProject($slug, $owner)['data'][0];
        self::assertFalse($open['locked']);
        self::assertSame('ログイン画面', $open['pins'][0]['insight']['screen']);

        // メンバー以外と書いた本人には返さない
        $public = $this->service()->listForProject($slug, null)['data'][0];
        self::assertArrayNotHasKey('insight', $public['pins'][0]);
    }

    public function test書いた本人には写真の幅と大きさの上限を返す(): void
    {
        $this->reviewConfig = ['limits' => ['screenshot_max_width' => 1000, 'screenshot_max_bytes' => 500000]];
        $slug = $this->project('p1', [$this->user('Owner')]);
        $rev = $this->user('Rev1');
        $draft = $this->service()->startDraft($slug, $rev);
        $rules = $this->service()->show((int)$draft['id'], $rev)['rules'];
        self::assertSame(1000, $rules['shot_max_width']);
        self::assertSame(500000, $rules['shot_max_bytes']);
    }
}
