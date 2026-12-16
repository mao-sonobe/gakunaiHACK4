<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\Http\App;
use Fbp\Http\Csrf;
use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Http\Router;
use PHPUnit\Framework\TestCase;

final class AppTest extends TestCase
{
    /** @var array<string, mixed> */
    private array $session = [];

    private function app(): App
    {
        $r = new Router();
        $r->add('POST', '/things', fn () => Response::data(['ok' => true], 201));
        $r->add('POST', '/widget/pins', fn () => Response::data(['ok' => true], 201));
        $r->add('GET', '/invalid', fn () => throw HttpException::validation(['one_fix' => '20字以上で書いてください']));
        $r->add('GET', '/boom', fn () => throw new \LogicException('秘密の詳細'));
        return new App($r, new Csrf($this->session));
    }

    public function testCSRFトークンがないと403(): void
    {
        $res = $this->app()->handle(new Request('POST', '/things'));
        self::assertSame(403, $res->status);
        self::assertStringContainsString('"code":"csrf_failed"', $res->body);
    }

    public function testCSRFトークンが違うと403(): void
    {
        (new Csrf($this->session))->token();
        $res = $this->app()->handle(new Request('POST', '/things', [], ['x-csrf-token' => str_repeat('0', 64)]));
        self::assertSame(403, $res->status);
    }

    public function testCSRFトークンが合えば通る(): void
    {
        $token = (new Csrf($this->session))->token();
        $res = $this->app()->handle(new Request('POST', '/things', [], ['x-csrf-token' => $token]));
        self::assertSame(201, $res->status);
    }

    public function testウィジェットはCSRFの対象外(): void
    {
        $res = $this->app()->handle(new Request('POST', '/widget/pins'));
        self::assertSame(201, $res->status);
    }

    public function test検証エラーは422と項目ごとの理由(): void
    {
        $res = $this->app()->handle(new Request('GET', '/invalid'));
        self::assertSame(422, $res->status);
        self::assertSame(
            '{"error":{"code":"validation_failed","message":"入力内容を確認してください","fields":{"one_fix":"20字以上で書いてください"}}}',
            $res->body,
        );
    }

    public function test想定外の例外は詳細を返さない(): void
    {
        $res = $this->app()->handle(new Request('GET', '/boom'));
        self::assertSame(500, $res->status);
        self::assertStringNotContainsString('秘密の詳細', $res->body);
    }
}
