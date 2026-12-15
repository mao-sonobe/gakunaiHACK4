<?php

declare(strict_types=1);

namespace Fbp\Support;

/** config/config.php の値を読む。ドット区切りのキーで取り出す（例：db.dsn） */
final class Config
{
    /** @param array<string, mixed> $values */
    public function __construct(private array $values)
    {
    }

    public static function load(string $path): self
    {
        if (!is_file($path)) {
            throw new \RuntimeException('設定ファイルがありません。config.sample.php をコピーして config.php を作ってください');
        }
        $values = require $path;
        if (!is_array($values)) {
            throw new \RuntimeException('config.php は配列を返してください');
        }
        return new self($values);
    }

    public function get(string $key, mixed $default = null): mixed
    {
        $cur = $this->values;
        foreach (explode('.', $key) as $part) {
            if (!is_array($cur) || !array_key_exists($part, $cur)) {
                return $default;
            }
            $cur = $cur[$part];
        }
        return $cur;
    }

    public function require(string $key): mixed
    {
        $v = $this->get($key);
        if ($v === null) {
            throw new \RuntimeException("設定 {$key} がありません");
        }
        return $v;
    }
}
