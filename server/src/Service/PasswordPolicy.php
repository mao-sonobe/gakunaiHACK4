<?php

declare(strict_types=1);

namespace Fbp\Service;

/** 決まった文字数以上で、よく使われるパスワードの一覧に入っていないこと（docs/04_api.md） */
final class PasswordPolicy
{
    /** @param list<string> $common */
    public function __construct(private int $minLength, private array $common)
    {
    }

    public static function fromFile(int $minLength, string $path): self
    {
        $lines = is_file($path) ? file($path, FILE_SKIP_EMPTY_LINES) : false;
        // 改行がCRLFでも読めるよう、前後の空白を落とす
        $common = array_values(array_filter(array_map(static fn (string $l): string => strtolower(trim($l)), $lines ?: []), static fn (string $l): bool => $l !== ''));
        if ($common === []) {
            // 空のまま動くと、よく使われるパスワードが黙って通る
            throw new \RuntimeException('よく使われるパスワードの一覧を読めません');
        }
        return new self($minLength, $common);
    }

    public function problem(string $password): ?string
    {
        if (mb_strlen($password) < $this->minLength) {
            return "パスワードは{$this->minLength}文字以上にしてください";
        }
        if (in_array(strtolower($password), $this->common, true)) {
            return 'よく使われるパスワードなので、別のものにしてください';
        }
        return null;
    }
}
