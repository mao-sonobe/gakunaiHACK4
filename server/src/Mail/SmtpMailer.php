<?php

declare(strict_types=1);

namespace Fbp\Mail;

use PHPMailer\PHPMailer\PHPMailer;

/** 本番用：SMTPで送る（PHPMailer）。設定は config.php の mail（docs/02_architecture.md の技術選定） */
final class SmtpMailer implements Mailer
{
    /** @param array{host: string, port?: int, user?: string, password?: string, secure?: string, from: string, from_name?: string} $cfg */
    public function __construct(private array $cfg)
    {
    }

    public function send(string $to, string $subject, string $body): void
    {
        $m = new PHPMailer(true);
        $m->isSMTP();
        $m->CharSet = 'UTF-8';
        $m->Host = $this->cfg['host'];
        $m->Port = (int)($this->cfg['port'] ?? 587);
        if (($this->cfg['user'] ?? '') !== '') {
            $m->SMTPAuth = true;
            $m->Username = $this->cfg['user'];
            $m->Password = (string)($this->cfg['password'] ?? '');
        }
        $m->SMTPSecure = (string)($this->cfg['secure'] ?? PHPMailer::ENCRYPTION_STARTTLS);
        $m->setFrom($this->cfg['from'], (string)($this->cfg['from_name'] ?? '学内フィードバック'));
        $m->addAddress($to);
        $m->Subject = $subject;
        $m->Body = $body;
        $m->send();
    }
}
