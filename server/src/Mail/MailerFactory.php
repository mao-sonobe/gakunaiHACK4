<?php

declare(strict_types=1);

namespace Fbp\Mail;

use Fbp\Support\Clock;
use Fbp\Support\Config;

/** config.php の mail.driver で、ファイルに書き出すか（開発）、SMTPで送るか（本番）を選ぶ */
final class MailerFactory
{
    public static function make(Config $config, string $root, Clock $clock): Mailer
    {
        if ($config->get('mail.driver', 'file') === 'smtp') {
            return new SmtpMailer((array)$config->require('mail.smtp'));
        }
        return new FileMailer($root . '/storage/mail', $clock);
    }
}
