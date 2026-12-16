<?php

declare(strict_types=1);

namespace Fbp\Mail;

use Fbp\Support\Clock;
use Fbp\Support\Config;

/** config.phpのmail.driverで、メールの送り方を選ぶ */
final class MailerFactory
{
    public static function make(Config $config, string $root, Clock $clock): Mailer
    {
        // 書いていないとき、手元（http）ではファイルに書き出し、本番では送れないと返す（届かないのに成功に見せない）
        $driver = $config->get('mail.driver') ?? ((bool)$config->get('app.secure_cookie', true) ? 'none' : 'file');
        return match ($driver) {
            'smtp' => new SmtpMailer((array)$config->require('mail.smtp')),
            'file' => new FileMailer($root . '/storage/mail', $clock),
            default => new UnavailableMailer(),
        };
    }
}
