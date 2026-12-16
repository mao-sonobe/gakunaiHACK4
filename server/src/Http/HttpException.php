<?php

declare(strict_types=1);

namespace Fbp\Http;

/** APIのエラー。入口でJSONにする（docs/04_api.mdの1章） */
final class HttpException extends \RuntimeException
{
    /** @param array<string, string> $fields */
    public function __construct(
        public readonly int $status,
        public readonly string $errorCode,
        string $message,
        public readonly array $fields = [],
        public readonly ?int $retryAfter = null,
    ) {
        parent::__construct($message);
    }

    public static function badRequest(string $message = 'リクエストの形が正しくありません'): self
    {
        return new self(400, 'bad_request', $message);
    }

    public static function serverError(): self
    {
        return new self(500, 'server_error', 'サーバーでエラーが起きました。時間をおいてお試しください');
    }

    public static function unauthenticated(): self
    {
        return new self(401, 'unauthenticated', 'ログインしてください');
    }

    public static function forbidden(string $message = 'この操作をする権限がありません'): self
    {
        return new self(403, 'forbidden', $message);
    }

    public static function csrfFailed(): self
    {
        return new self(403, 'csrf_failed', '画面を読み込み直してから、もう一度お試しください');
    }

    public static function notFound(): self
    {
        return new self(404, 'not_found', '見つかりません');
    }

    /** @param array<string, string> $fields */
    public static function validation(array $fields): self
    {
        return new self(422, 'validation_failed', '入力内容を確認してください', $fields);
    }
}
