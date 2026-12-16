<?php

declare(strict_types=1);

namespace Fbp\Service;

/** OAuthの決まった形（{"error": "...", "error_description": "..."}）で返すエラー */
final class McpOAuthException extends \RuntimeException
{
    public function __construct(public readonly string $error, string $description, public readonly int $status = 400)
    {
        parent::__construct($description);
    }
}
