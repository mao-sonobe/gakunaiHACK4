<?php

declare(strict_types=1);

namespace Fbp\Tests\Unit\External;

use Fbp\External\HttpTransport;
use Fbp\External\TransportException;

/** 決めておいた返事を順番に返す。送られたリクエストは$requestsに残す */
final class FakeTransport implements HttpTransport
{
    /** @var list<array{url: string, headers: array<string, string>, body: array<string, mixed>, timeout: int}> */
    public array $requests = [];

    /** @param list<array{status: int, body: string}|TransportException> $responses */
    public function __construct(private array $responses)
    {
    }

    /** contentにtextブロックを1つ持つ、成功の返事 */
    public static function ok(string $text, int $inputTokens = 100, int $outputTokens = 50): array
    {
        return ['status' => 200, 'body' => json_encode([
            'model' => 'claude-sonnet-5-5',
            'stop_reason' => 'end_turn',
            'content' => [['type' => 'thinking', 'thinking' => '', 'signature' => 'sig'], ['type' => 'text', 'text' => $text]],
            'usage' => ['input_tokens' => $inputTokens, 'output_tokens' => $outputTokens],
        ], JSON_THROW_ON_ERROR)];
    }

    public function post(string $url, array $headers, string $body, int $timeoutSeconds): array
    {
        $this->requests[] = [
            'url' => $url,
            'headers' => $headers,
            'body' => json_decode($body, true, 512, JSON_THROW_ON_ERROR),
            'timeout' => $timeoutSeconds,
        ];
        $next = array_shift($this->responses);
        if ($next === null) {
            throw new \LogicException('用意した返事より多く呼ばれました');
        }
        if ($next instanceof TransportException) {
            throw $next;
        }
        return $next;
    }
}
