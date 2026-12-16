<?php

declare(strict_types=1);

namespace Fbp\Http;

final class Request
{
    /** @var array<string, string> */
    private array $params = [];

    /**
     * @param array<string, string> $query
     * @param array<string, string> $headers キーは小文字
     */
    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $query = [],
        public readonly array $headers = [],
        public readonly string $body = '',
        /** @var array<string, mixed> multipartのフォーム（$_POST） */
        public readonly array $form = [],
        /** @var array<string, mixed> アップロード（$_FILES） */
        public readonly array $files = [],
    ) {
    }

    /** $basePath より後ろのパスを取り出す（例：/fbp/api/projects → /projects）。Cookieを使わない入口の本文は、上限の次の1バイトまでしか読まない */
    public static function fromGlobals(string $basePath, int $maxCookielessBody = PHP_INT_MAX - 1): self
    {
        $path = (string)parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
        if ($basePath !== '' && str_starts_with($path, $basePath)) {
            $path = substr($path, strlen($basePath));
        }
        $headers = [];
        foreach ($_SERVER as $k => $v) {
            if (str_starts_with($k, 'HTTP_')) {
                $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string)$v;
            }
        }
        // Apacheの設定によってはAuthorizationがREDIRECT_ 付きで来るか、まったく来ない
        if (!isset($headers['authorization'])) {
            $auth = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? (function_exists('getallheaders') ? (array_change_key_case((array)getallheaders())['authorization'] ?? null) : null);
            if (is_string($auth) && $auth !== '') {
                $headers['authorization'] = $auth;
            }
        }
        if (isset($_SERVER['CONTENT_TYPE'])) {
            $headers['content-type'] = (string)$_SERVER['CONTENT_TYPE'];
        }
        $request = new self(
            strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'),
            '/' . trim($path, '/'),
            self::parseQuery((string)($_SERVER['QUERY_STRING'] ?? '')),
            $headers,
            '',
            $_POST,
            $_FILES,
        );
        // ほかのサイトからも呼ばれる入口では、大きな本文をメモリに載せない。超えたかどうかはAppが見て413にする
        return $request->withBody((string)file_get_contents('php://input', false, null, 0, $request->usesSession() ? null : $maxCookielessBody + 1));
    }

    /** 同じ名前の繰り返し（tag=react&tag=php）はカンマでつなぐ。$_GETだと最後の値しか残らない @return array<string, string> */
    public static function parseQuery(string $query): array
    {
        $out = [];
        foreach (explode('&', $query) as $pair) {
            if ($pair === '') {
                continue;
            }
            [$name, $value] = array_map('urldecode', explode('=', $pair, 2) + [1 => '']);
            $out[$name] = isset($out[$name]) ? $out[$name] . ',' . $value : $value;
        }
        return $out;
    }

    public function header(string $name): ?string
    {
        return $this->headers[strtolower($name)] ?? null;
    }

    /** @return array<string, mixed> */
    public function json(): array
    {
        if ($this->body === '') {
            return [];
        }
        $data = json_decode($this->body, true);
        if (!is_array($data)) {
            throw HttpException::badRequest('JSONが正しくありません');
        }
        return $data;
    }

    private function withBody(string $body): self
    {
        return new self($this->method, $this->path, $this->query, $this->headers, $body, $this->form, $this->files);
    }

    /** @param array<string, string> $params */
    public function withParams(array $params): self
    {
        $clone = clone $this;
        $clone->params = $params;
        return $clone;
    }

    public function param(string $name): string
    {
        return $this->params[$name] ?? '';
    }

    /** Cookieのセッションを使うか。動作確認、ウィジェット（/widget/*）、MCP（/mcp、Authorization: Bearerで確かめる）、MCPのアプリが直接呼ぶOAuthの入口は使わないので、セッションのファイルも作らない */
    public function usesSession(): bool
    {
        return !in_array($this->path, ['/health', '/mcp', '/oauth/register', '/oauth/token'], true)
            && !str_starts_with($this->path, '/widget/') && !str_contains($this->path, '/.well-known/');
    }

    public function isStateChanging(): bool
    {
        return in_array($this->method, ['POST', 'PUT', 'PATCH', 'DELETE'], true);
    }
}
