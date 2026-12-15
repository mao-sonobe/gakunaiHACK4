<?php

declare(strict_types=1);

namespace Fbp\Support;

/** $_SESSION の薄い包み。テストでは配列を渡す */
final class Session
{
    /** @var \Closure(): void */
    private \Closure $regenerate;

    /** @param array<string, mixed> $data */
    public function __construct(private array &$data, ?\Closure $regenerate = null)
    {
        $this->regenerate = $regenerate ?? static function (): void {
        };
    }

    public function get(string $key): mixed
    {
        return $this->data[$key] ?? null;
    }

    public function set(string $key, mixed $value): void
    {
        $this->data[$key] = $value;
    }

    /** ログインのたびにセッションIDを作り直す（docs/09_security_privacy.md の2章） */
    public function regenerate(): void
    {
        ($this->regenerate)();
    }

    public function clear(): void
    {
        foreach (array_keys($this->data) as $k) {
            unset($this->data[$k]);
        }
    }
}
