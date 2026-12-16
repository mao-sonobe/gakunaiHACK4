<?php

declare(strict_types=1);

namespace Fbp\Mail;

use Fbp\Http\HttpException;

/** メールの設定がないときに使う。送ったことにせず、送れないと返す */
final class UnavailableMailer implements Mailer
{
    public function send(string $to, string $subject, string $body): void
    {
        throw new HttpException(503, 'mail_unavailable', 'メールを送れません。運営に連絡してください');
    }
}
