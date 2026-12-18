<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\External\CurlImageFetcher;
use Fbp\Service\ThumbnailService;
use PHPUnit\Framework\TestCase;

final class ThumbnailParsingTest extends TestCase
{
    public function testogimageをtwitterimageより先に使う(): void
    {
        $html = '<head><meta name="twitter:image" content="/tw.png"><meta property="og:image" content="https://x.example/og.png" /></head>';
        self::assertSame('https://x.example/og.png', ThumbnailService::metaImage($html));
        self::assertSame('/tw.png', ThumbnailService::metaImage('<meta content=\'/tw.png\' name=\'twitter:image\'>'));
        self::assertNull(ThumbnailService::metaImage('<meta property="og:title" content="x"><meta property="og:image" content="">'));
    }

    public function testGitHubが自動で作るカードは使わない(): void
    {
        self::assertTrue(ThumbnailService::isGitHubAutoCard('https://opengraph.githubassets.com/abc/mao/ofukuro'));
        self::assertFalse(ThumbnailService::isGitHubAutoCard('https://repository-images.githubusercontent.com/1/abc'));
    }

    public function testREADMEの画像を出てくる順にバッジとSVGとコードの中を飛ばして返す(): void
    {
        $md = "# おふくろの味\n"
            . "[![CI](https://github.com/mao/ofukuro/actions/workflows/ci.yml/badge.svg)](x) ![v](https://img.shields.io/npm/v/x)\n"
            . "```\n![例](example.png)\n```\n"
            . "![画面](docs/screen.png \"トップ\")\n"
            . "<img width=\"400\" src=\"https://github.com/user-attachments/assets/1\">\n"
            . "![ロゴ](logo.svg)\n![画面](docs/screen.png)\n";
        self::assertSame(['docs/screen.png', 'https://github.com/user-attachments/assets/1'], ThumbnailService::readmeImages($md));
    }

    public function test相対URLを絶対URLにしhttpsでなければ使わない(): void
    {
        self::assertSame('https://a.example/img/og.png', CurlImageFetcher::resolve('/img/og.png', 'https://a.example/app/index.html'));
        self::assertSame('https://a.example/app/og.png', CurlImageFetcher::resolve('og.png', 'https://a.example/app/index.html'));
        self::assertSame('https://raw.githubusercontent.com/m/r/HEAD/img/a.png', CurlImageFetcher::resolve('./docs/../img/a.png', 'https://raw.githubusercontent.com/m/r/HEAD/'));
        self::assertSame('https://cdn.example/a.png', CurlImageFetcher::resolve('//cdn.example/a.png', 'https://a.example/'));
        self::assertNull(CurlImageFetcher::resolve('http://a.example/a.png', 'https://a.example/'));
        self::assertNull(CurlImageFetcher::resolve('data:image/png;base64,AAAA', 'https://a.example/'));
        self::assertNull(CurlImageFetcher::resolve('javascript:alert(1)', 'https://a.example/'));
    }
}
