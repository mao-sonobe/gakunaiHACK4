<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\Service\FrameCheckService;
use PHPUnit\Framework\TestCase;

final class FrameCheckServiceTest extends TestCase
{
    private const APP = 'https://feedback.example.ac.jp';

    public function test何も止めていなければ枠に出せる(): void
    {
        self::assertTrue(FrameCheckService::allows([], self::APP));
        self::assertTrue(FrameCheckService::allows(['x-frame-options' => 'ALLOWALL'], self::APP));
    }

    public function testXFrameOptionsのDENYとSAMEORIGINは出せない(): void
    {
        self::assertFalse(FrameCheckService::allows(['x-frame-options' => 'DENY'], self::APP));
        self::assertFalse(FrameCheckService::allows(['x-frame-options' => 'sameorigin'], self::APP));
    }

    public function testframeancestorsはXFrameOptionsより先に見てこのサイトか全部を許すときだけ出せる(): void
    {
        self::assertFalse(FrameCheckService::allows(['content-security-policy' => "default-src 'self'; frame-ancestors 'self'"], self::APP));
        self::assertFalse(FrameCheckService::allows(['content-security-policy' => "frame-ancestors 'none'"], self::APP));
        self::assertTrue(FrameCheckService::allows(['content-security-policy' => 'frame-ancestors *', 'x-frame-options' => 'DENY'], self::APP));
        self::assertTrue(FrameCheckService::allows(['content-security-policy' => "frame-ancestors 'self' https://feedback.example.ac.jp/"], self::APP));
        self::assertTrue(FrameCheckService::allows(['content-security-policy' => 'frame-ancestors https:'], self::APP));
    }
}
