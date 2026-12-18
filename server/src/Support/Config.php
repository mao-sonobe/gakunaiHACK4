<?php

declare(strict_types=1);

namespace Fbp\Support;

/** config/config.phpの値を読む。ドット区切りのキーで取り出す（例：db.dsn） */
final class Config
{
    private static ?self $sample = null;

    /** @param array<string, mixed> $values */
    public function __construct(private array $values)
    {
    }

    public static function load(string $path): self
    {
        if (!is_file($path)) {
            throw new \RuntimeException('設定ファイルがありません。config.sample.phpをコピーしてconfig.phpを作ってください');
        }
        $values = require $path;
        if (!is_array($values)) {
            throw new \RuntimeException('config.phpは配列を返してください');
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

    /**
     * 回数や文字数などの数値。config.phpに書いていないキーは、見本（config.sample.php）の値を使う。
     * 初期値をコードに書かないための入口で、どちらにもないキーは例外にする（CLAUDE.md）
     */
    public function int(string $key): int
    {
        self::$sample ??= new self(require dirname(__DIR__, 2) . '/config/config.sample.php');
        return (int)($this->get($key) ?? self::$sample->require($key));
    }

    /** 区切りなどの数値の並び。書いていなければ見本の値を使う @return list<int> */
    public function ints(string $key): array
    {
        self::$sample ??= new self(require dirname(__DIR__, 2) . '/config/config.sample.php');
        $v = $this->get($key) ?? self::$sample->require($key);
        if (!is_array($v)) {
            throw new \RuntimeException("設定 {$key}は数値の並びにしてください");
        }
        return array_values(array_map('intval', $v));
    }

    public function require(string $key): mixed
    {
        $v = $this->get($key);
        if ($v === null) {
            throw new \RuntimeException("設定 {$key}がありません");
        }
        return $v;
    }
}
