<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Repository\MigrationRepository;
use Fbp\Support\Config;
use Fbp\Tests\Db\TestDatabase;
use PHPUnit\Framework\TestCase;

final class SafetyTest extends TestCase
{
    /** @var array<string, mixed> */
    private array $server;

    protected function setUp(): void
    {
        $this->server = $_SERVER;
    }

    protected function tearDown(): void
    {
        $_SERVER = $this->server;
    }

    public function test設置パスを外しヘッダー名を小文字にする(): void
    {
        $_SERVER['REQUEST_URI'] = '/fbp/api/projects/a?x=1';
        $_SERVER['REQUEST_METHOD'] = 'post';
        $_SERVER['HTTP_X_CSRF_TOKEN'] = 'abc';
        $request = Request::fromGlobals('/fbp/api');
        self::assertSame('/projects/a', $request->path);
        self::assertSame('POST', $request->method);
        self::assertSame('abc', $request->header('X-CSRF-Token'));
    }

    public function test同じ名前のクエリはカンマでつなぐ(): void
    {
        self::assertSame(['tag' => 'react,php', 'q' => 'a b', 'x' => ''], Request::parseQuery('tag=react&tag=php&q=a+b&x'));
        self::assertSame([], Request::parseQuery(''));
    }

    public function test動作確認とウィジェットではセッションを使わない(): void
    {
        self::assertFalse((new Request('GET', '/health'))->usesSession());
        self::assertFalse((new Request('POST', '/widget/session'))->usesSession());
        self::assertFalse((new Request('POST', '/mcp'))->usesSession());
        self::assertTrue((new Request('GET', '/me/mcp-tokens'))->usesSession());
        self::assertTrue((new Request('GET', '/auth/me'))->usesSession());
    }

    public function testJSONにできないデータは空の200にせず例外にする(): void
    {
        $this->expectException(\JsonException::class);
        Response::data(['name' => "\xff"]);
    }

    public function testマイグレーションのファイルがないフォルダは成功にしない(): void
    {
        $pdo = new \PDO('sqlite::memory:', null, null, [\PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION]);
        $this->expectExceptionMessage('マイグレーションのファイルが見つかりません');
        (new MigrationRepository($pdo))->migrate(__DIR__ . '/nothing');
    }

    public function test設定にない数値は見本の値を使い見本にもなければ例外(): void
    {
        self::assertSame(12, (new Config(['limits' => ['password_min' => 12]]))->int('limits.password_min'));
        self::assertSame(10, (new Config([]))->int('limits.password_min'));
        $this->expectException(\RuntimeException::class);
        (new Config([]))->int('limits.nothing');
    }

    public function test名前がテスト用でないDBは消さない(): void
    {
        TestDatabase::assertTestName('fbp_test');
        $this->expectException(\RuntimeException::class);
        TestDatabase::assertTestName('fbp');
    }
}
