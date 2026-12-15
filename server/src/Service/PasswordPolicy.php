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
        $lines = is_file($path) ? file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) : [];
        return new self($minLength, array_map('strtolower', $lines ?: []));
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
