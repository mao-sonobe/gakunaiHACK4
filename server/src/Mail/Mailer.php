<?php

declare(strict_types=1);

namespace Fbp\Mail;

/** メールを送る口。本番のSMTPは別の段で足す */
interface Mailer
{
    public function send(string $to, string $subject, string $body): void;
}
