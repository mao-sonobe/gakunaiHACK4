<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Http\Router;
use PHPUnit\Framework\TestCase;

final class RouterTest extends TestCase
{
    private function router(): Router
    {
        $r = new Router();
        $r->add('GET', '/projects/{slug}', fn (Request $q) => Response::data(['slug' => $q->param('slug')]));
        $r->add('PATCH', '/projects/{slug}', fn (Request $q) => Response::noContent());
        $r->add('GET', '/projects', fn () => Response::data([]));
        return $r;
    }

    public function testパスの値を取り出す(): void
    {
        $res = $this->router()->dispatch(new Request('GET', '/projects/ofukuro-no-aji'));
        self::assertSame('{"data":{"slug":"ofukuro-no-aji"}}', $res->body);
    }

    public function testないパスは404(): void
    {
        $this->expectExceptionObject(HttpException::notFound());
        $this->router()->dispatch(new Request('GET', '/nothing'));
    }

    public function testメソッドが違えば405(): void
    {
        try {
            $this->router()->dispatch(new Request('DELETE', '/projects/x'));
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(405, $e->status);
        }
    }

    public function test部分一致はしない(): void
    {
        $this->expectException(HttpException::class);
        $this->router()->dispatch(new Request('GET', '/projects/a/b'));
    }
}
