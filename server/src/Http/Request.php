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
        /** @var array<string, mixed> multipart のフォーム（$_POST） */
        public readonly array $form = [],
        /** @var array<string, mixed> アップロード（$_FILES） */
        public readonly array $files = [],
    ) {
    }

    /** $basePath より後ろのパスを取り出す（例：/fbp/api/projects → /projects） */
    public static function fromGlobals(string $basePath): self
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
        // Apache の設定によっては Authorization が REDIRECT_ 付きで来るか、まったく来ない
        if (!isset($headers['authorization'])) {
            $auth = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? (function_exists('getallheaders') ? (array_change_key_case((array)getallheaders())['authorization'] ?? null) : null);
            if (is_string($auth) && $auth !== '') {
                $headers['authorization'] = $auth;
            }
        }
        if (isset($_SERVER['CONTENT_TYPE'])) {
            $headers['content-type'] = (string)$_SERVER['CONTENT_TYPE'];
        }
        return new self(
            strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'),
            '/' . trim($path, '/'),
            array_map('strval', $_GET),
            $headers,
            (string)file_get_contents('php://input'),
            $_POST,
            $_FILES,
        );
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

    public function isStateChanging(): bool
    {
        return in_array($this->method, ['POST', 'PUT', 'PATCH', 'DELETE'], true);
    }
}
