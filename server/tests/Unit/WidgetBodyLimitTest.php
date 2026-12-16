<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\Http\App;
use Fbp\Http\Csrf;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Http\Router;
use PHPUnit\Framework\TestCase;

final class WidgetBodyLimitTest extends TestCase
{
    public function test大きすぎる本文は中身を読まずに413(): void
    {
        $session = [];
        $r = new Router();
        $r->add('POST', '/widget/events', fn () => Response::noContent());
        $app = new App($r, new Csrf($session), null, 1000);
        self::assertSame(204, $app->handle(new Request('POST', '/widget/events', [], [], str_repeat('a', 1000)))->status);
        $res = $app->handle(new Request('POST', '/widget/events', [], [], str_repeat('a', 1001)));
        self::assertSame(413, $res->status);
        self::assertStringContainsString('"code":"payload_too_large"', $res->body);
    }
}
