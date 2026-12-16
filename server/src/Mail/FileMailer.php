<?php

declare(strict_types=1);

namespace Fbp\Mail;

use Fbp\Support\Clock;

/**
 * 開発用：送る代わりに storage/mail/ に1通1ファイルで書き出す。
 * 中にトークン入りのURLが入るので、このフォルダは Git に入れない
 */
final class FileMailer implements Mailer
{
    public function __construct(private string $dir, private Clock $clock)
    {
    }

    public function send(string $to, string $subject, string $body): void
    {
        $name = $this->clock->now()->format('Ymd-His') . '-' . bin2hex(random_bytes(4)) . '.eml';
        $text = "To: {$to}\nSubject: {$subject}\n\n{$body}\n";
        if (@file_put_contents($this->dir . '/' . $name, $text, LOCK_EX) === false) {
            throw new \RuntimeException('メールを書き出せませんでした');
        }
    }
}
