<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\External;

use Fbp\External\ClaudeClient;
use Fbp\External\ClaudeRequestFailedException;
use Fbp\External\ClaudeUnavailableException;
use Fbp\External\TransportException;
use Fbp\Support\Config;
use PHPUnit\Framework\TestCase;

final class ClaudeClientTest extends TestCase
{
    private function client(FakeTransport $transport, bool $serverFallback = true): ClaudeClient
    {
        return new ClaudeClient($transport, 'test-key', 16000, 180, $serverFallback);
    }

    private function send(ClaudeClient $client): void
    {
        $client->send('claude-sonnet-5-5', 'system', [['role' => 'user', 'content' => 'hello']]);
    }

    public function testリクエストに必要なヘッダーと項目が入る(): void
    {
        $transport = new FakeTransport([FakeTransport::ok('{}')]);
        $this->send($this->client($transport));

        $request = $transport->requests[0];
        self::assertSame('https://api.anthropic.com/v1/messages', $request['url']);
        self::assertSame('test-key', $request['headers']['x-api-key']);
        self::assertSame('2026-10-21', $request['headers']['anthropic-version']);
        self::assertSame('server-side-fallback-2026-07-01', $request['headers']['anthropic-beta']);
        self::assertSame('claude-sonnet-5-5', $request['body']['model']);
        self::assertSame(16000, $request['body']['max_tokens']);
        self::assertSame('system', $request['body']['system']);
        self::assertSame('default', $request['body']['fallbacks']);
        self::assertSame(180, $request['timeout']);
    }

    public function test任せ直しを切ると項目もヘッダーも送らない(): void
    {
        $transport = new FakeTransport([FakeTransport::ok('{}')]);
        $this->send($this->client($transport, serverFallback: false));

        self::assertArrayNotHasKey('anthropic-beta', $transport->requests[0]['headers']);
        self::assertArrayNotHasKey('fallbacks', $transport->requests[0]['body']);
    }

    public function test文章のブロックだけをつなぎ、contentはそのまま持つ(): void
    {
        $transport = new FakeTransport([FakeTransport::ok('{"items":[]}', 120, 30)]);
        $response = $this->client($transport)->send('claude-sonnet-5-5', 'system', [['role' => 'user', 'content' => 'hello']]);

        self::assertSame('{"items":[]}', $response->text);
        self::assertCount(2, $response->content, '考えた過程のブロックも残す');
        self::assertSame(120, $response->inputTokens);
        self::assertSame(30, $response->outputTokens);
        self::assertSame('end_turn', $response->stopReason);
    }

    public function test届かなければUnavailable(): void
    {
        $this->expectException(ClaudeUnavailableException::class);
        $this->send($this->client(new FakeTransport([new TransportException('timeout')])));
    }

    public function test混んでいればUnavailable(): void
    {
        foreach ([429, 500, 529] as $status) {
            try {
                $this->send($this->client(new FakeTransport([['status' => $status, 'body' => '{"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}']])));
                self::fail("HTTP {$status}で例外が出ませんでした");
            } catch (ClaudeUnavailableException $e) {
                self::assertStringContainsString("HTTP {$status}", $e->getMessage());
            }
        }
    }

    public function testキーの誤りなどはFailedでエラーの種類が残る(): void
    {
        try {
            $this->send($this->client(new FakeTransport([['status' => 401, 'body' => '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}']])));
            self::fail('例外が出ませんでした');
        } catch (ClaudeRequestFailedException $e) {
            self::assertStringContainsString('authentication_error', $e->getMessage());
            self::assertStringNotContainsString('test-key', $e->getMessage(), 'APIキーをエラー文に入れない');
        }
    }

    public function test断られたらFailedで理由の分類が残る(): void
    {
        $body = json_encode([
            'stop_reason' => 'refusal',
            'stop_details' => ['type' => 'refusal', 'category' => 'general_harms'],
            'content' => [],
        ], JSON_THROW_ON_ERROR);
        $this->expectException(ClaudeRequestFailedException::class);
        $this->expectExceptionMessage('general_harms');
        $this->send($this->client(new FakeTransport([['status' => 200, 'body' => $body]])));
    }

    public function test読めない返事はFailed(): void
    {
        $this->expectException(ClaudeRequestFailedException::class);
        $this->send($this->client(new FakeTransport([['status' => 200, 'body' => '<html>proxy error</html>']])));
    }

    public function testキーが空なら作らない(): void
    {
        $sample = require dirname(__DIR__, 3) . '/config/config.sample.php';
        $this->expectException(\RuntimeException::class);
        $this->expectExceptionMessage('ai.api_key');
        ClaudeClient::fromConfig(new Config($sample), new FakeTransport([]));
    }

    public function testトークンを数えるときは数える口に送り任せ直しの項目を付けない(): void
    {
        $transport = new FakeTransport([['status' => 200, 'body' => '{"input_tokens":81234}']]);
        $tokens = $this->client($transport)->countTokens('claude-sonnet-5-5', 'system', [['role' => 'user', 'content' => 'hello']]);

        self::assertSame(81234, $tokens);
        $request = $transport->requests[0];
        self::assertSame('https://api.anthropic.com/v1/messages/count_tokens', $request['url']);
        self::assertSame('test-key', $request['headers']['x-api-key']);
        self::assertArrayNotHasKey('anthropic-beta', $request['headers']);
        self::assertSame(['model', 'system', 'messages'], array_keys($request['body']));
    }

    public function testトークンを数えられなければFailedかUnavailable(): void
    {
        try {
            $this->client(new FakeTransport([['status' => 200, 'body' => '{"usage":{}}']]))->countTokens('m', 's', []);
            self::fail('読めない返事で例外が出ませんでした');
        } catch (ClaudeRequestFailedException) {
        }
        $this->expectException(ClaudeUnavailableException::class);
        $this->client(new FakeTransport([['status' => 529, 'body' => '{}']]))->countTokens('m', 's', []);
    }
}
