<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\WidgetRepository;
use Fbp\Service\WidgetSettingsService;
use Fbp\Support\Config;

final class WidgetSettingsServiceTest extends ReviewTestCase
{
    private function settings(): WidgetSettingsService
    {
        return new WidgetSettingsService(new ProjectRepository($this->pdo), new WidgetRepository($this->pdo), new Config(['app' => ['url' => 'https://fbp.example']]));
    }

    public function testオリジンはhttpsとlocalhostだけでパスやクエリは使えない(): void
    {
        self::assertSame('https://ofukuro.vercel.app', WidgetSettingsService::normalize('https://Ofukuro.vercel.app/'));
        self::assertSame('http://localhost:5173', WidgetSettingsService::normalize('http://localhost:5173'));
        self::assertSame('https://ofukuro.vercel.app', WidgetSettingsService::normalize('https://ofukuro.vercel.app:443'));
        self::assertSame('http://localhost', WidgetSettingsService::normalize('http://localhost:80'));
        self::assertSame('https://x.example:8443', WidgetSettingsService::normalize('https://x.example:8443'));
        foreach (['http://ofukuro.example', 'https://x.example/path', 'https://x.example?q=1', 'javascript:alert(1)', 'https://u:p@x.example', '*', ''] as $bad) {
            self::assertNull(WidgetSettingsService::normalize($bad), $bad);
        }
    }

    public function test作者は許可するオリジンを置き換えられメンバー以外は触れない(): void
    {
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $out = $this->settings()->setOrigins('a', $author, ['origins' => ['https://ofukuro.vercel.app', 'http://localhost:5173', 'https://ofukuro.vercel.app/']]);
        self::assertSame(['https://ofukuro.vercel.app', 'http://localhost:5173'], $out['origins']);
        self::assertStringContainsString('src="https://fbp.example/widget.js"', $out['embed_code']);
        self::assertFalse($out['connected']);
        try {
            $this->settings()->setOrigins('a', $author, ['origins' => ['http://evil.example']]);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
        }
        try {
            $this->settings()->show('a', $this->user('Stranger'));
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
    }

    public function test鍵を作り直すと新しい鍵になり行動ログのスイッチも切れる(): void
    {
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $old = $this->settings()->show('a', $author)['widget_key'];
        $new = $this->settings()->regenerateKey('a', $author)['widget_key'];
        self::assertNotSame($old, $new);
        self::assertMatchesRegularExpression('/^[0-9a-f]{32}$/', $new);
        self::assertNull((new WidgetRepository($this->pdo))->projectByKey($old));
        self::assertFalse($this->settings()->update('a', $author, ['tracking_enabled' => false])['tracking_enabled']);
    }
}
