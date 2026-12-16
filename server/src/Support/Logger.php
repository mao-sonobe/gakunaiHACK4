<?php

declare(strict_types=1);

namespace Fbp\Support;

/** 1行1JSONのログ。個人情報は書かない（docs/11_dev_guide.mdの7章） */
final class Logger
{
    public function __construct(private string $dir, private string $requestId, private Clock $clock)
    {
    }

    /** @param array<string, mixed> $context */
    public function log(string $level, string $message, array $context = []): void
    {
        $now = $this->clock->now();
        $line = json_encode([
            'time' => $now->format('Y-m-d\\TH:i:s.v\\Z'),
            'level' => $level,
            'request_id' => $this->requestId,
            'message' => $message,
            'context' => $context,
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
        if (@file_put_contents($this->dir . '/app-' . $now->format('Y-m-d') . '.log', $line . "\n", FILE_APPEND | LOCK_EX) === false) {
            // ファイルに書けないときは、PHPのエラーログ（Apacheのログ）に残す
            error_log((string)$line);
        }
    }

    /** @param array<string, mixed> $context */
    public function error(string $message, array $context = []): void
    {
        $this->log('error', $message, $context);
    }
}
