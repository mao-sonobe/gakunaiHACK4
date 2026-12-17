<?php

declare(strict_types=1);

namespace Fbp\Http;

final class Response
{
    /** @param array<string, string> $headers */
    public function __construct(
        public readonly int $status,
        public readonly string $body = '',
        public readonly array $headers = [],
    ) {
    }

    /** 成功は {"data": ...}（docs/04_api.mdの1章） */
    public static function data(mixed $data, int $status = 200, ?array $meta = null): self
    {
        $payload = ['data' => $data];
        if ($meta !== null) {
            $payload['meta'] = $meta;
        }
        return self::json($payload, $status);
    }

    /** @param array<string, mixed> $payload */
    public static function json(array $payload, int $status = 200): self
    {
        return new self(
            $status,
            // 不正なUTF-8などでJSONにできないときは例外にして、Appで500とログにする（空の200を返さない）
            json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
            ['Content-Type' => 'application/json; charset=utf-8'],
        );
    }

    /** @param array<string, string> $headers */
    public function withHeaders(array $headers): self
    {
        return $headers === [] ? $this : new self($this->status, $this->body, $headers + $this->headers);
    }

    public static function noContent(): self
    {
        return new self(204);
    }

    public static function fromException(HttpException $e): self
    {
        $error = ['code' => $e->errorCode, 'message' => $e->getMessage()];
        if ($e->fields !== []) {
            $error['fields'] = $e->fields;
        }
        $res = self::json(['error' => $error], $e->status);
        if ($e->retryAfter !== null) {
            return new self($res->status, $res->body, $res->headers + ['Retry-After' => (string)$e->retryAfter]);
        }
        return $res;
    }

    public function send(): void
    {
        http_response_code($this->status);
        foreach ($this->headers as $name => $value) {
            header($name . ': ' . $value);
        }
        echo $this->body;
    }
}
