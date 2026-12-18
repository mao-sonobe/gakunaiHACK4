<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Mail\Mailer;
use Fbp\Repository\NotificationRepository;
use Fbp\Service\NotificationService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class NotificationServiceTest extends ReviewTestCase
{
    /** @var list<array{0: string, 1: string, 2: string}> */
    public array $mails = [];
    public string $broken = '';

    private function notifications(): NotificationService
    {
        $test = $this;
        $mailer = new class ($test) implements Mailer {
            public function __construct(private NotificationServiceTest $t)
            {
            }

            public function send(string $to, string $subject, string $body): void
            {
                if ($to === $this->t->broken) {
                    throw new \RuntimeException('recipient rejected: ' . $to);
                }
                $this->t->mails[] = [$to, $subject, $body];
            }
        };
        return new NotificationService(new NotificationRepository($this->pdo), $mailer, new Config(['app' => ['url' => 'https://fbp.example']]), new Clock(new DateTimeImmutable($this->now)));
    }

    public function testレビューが届くと作者全員に通知が出て既読にできる(): void
    {
        $a1 = $this->user('A1');
        $a2 = $this->user('A2');
        $this->project('a', [$a1, $a2]);
        $this->review('a', $this->user('R'));
        $out = $this->notifications()->list($a1, []);
        self::assertSame(1, $out['meta']['unread_count']);
        self::assertSame('「A」にレビューが届きました', $out['data'][0]['text']);
        self::assertSame('/projects/a/dashboard?tab=reviews', $out['data'][0]['link']);
        self::assertSame(0, $this->notifications()->markRead($a1, []));
        self::assertSame(1, $this->notifications()->list($a2, [])['meta']['unread_count']);
    }

    public function testメールは人ごと種類ごとに1通にまとめ1時間に1通まで(): void
    {
        $a1 = $this->user('A1');
        $off = $this->user('Off');
        $this->pdo->exec("UPDATE users SET notify_email = 0 WHERE display_name = 'Off'");
        $this->project('a', [$a1, $off]);
        $this->review('a', $this->user('R1'));
        $this->review('a', $this->user('R2'));
        self::assertSame(1, $this->notifications()->sendPendingEmails());
        self::assertSame('a1@stu.example.ac.jp', $this->mails[0][0]);
        self::assertSame('【patch note】「A」にレビューが届きました ほか1件', $this->mails[0][1]);
        self::assertStringContainsString('https://fbp.example/projects/a/dashboard?tab=reviews', $this->mails[0][2]);
        // 30分後に届いた分は、まだ送らない
        $this->now = '2026-12-16 03:30:00';
        $this->review('a', $this->user('R3'));
        self::assertSame(0, $this->notifications()->sendPendingEmails());
        $this->now = '2026-12-16 04:10:00';
        self::assertSame(1, $this->notifications()->sendPendingEmails());
        self::assertCount(2, $this->mails);
    }

    public function test1人に送れなくてもほかの人には届き時間をおいて試し直す(): void
    {
        $this->project('a', [$this->user('A1'), $this->user('A2')]);
        $this->review('a', $this->user('R1'));
        $this->broken = 'a1@stu.example.ac.jp';
        self::assertSame(1, $this->notifications()->sendPendingEmails());
        self::assertSame(['a2@stu.example.ac.jp'], array_column($this->mails, 0));
        $this->broken = '';
        $this->now = '2026-12-16 03:10:00';
        self::assertSame(0, $this->notifications()->sendPendingEmails());
        $this->now = '2026-12-16 04:10:00';
        self::assertSame(1, $this->notifications()->sendPendingEmails());
        self::assertSame('a1@stu.example.ac.jp', $this->mails[1][0]);
    }

    public function test古い通知はメールで送らない(): void
    {
        $a1 = $this->user('A1');
        $this->project('a', [$a1]);
        $this->review('a', $this->user('R1'));
        $this->pdo->exec("UPDATE notifications SET created_at = '2026-12-08 03:00:00'");
        self::assertSame(0, $this->notifications()->sendPendingEmails());
        self::assertSame(1, $this->notifications()->list($a1, [])['meta']['unread_count']);
    }

    public function test1対1方式で解放されたら作者に知らせるがメールは送らない(): void
    {
        $this->mode('one_for_one');
        $author = $this->user('Author');
        $this->project('a', [$author]);
        $this->review('a', $this->user('R'));
        $this->review($this->project('b', [$this->user('B')]), $author);
        $texts = array_column($this->notifications()->list($author, [])['data'], 'text');
        self::assertContains('「A」に届いたレビューが1件読めるようになりました', $texts);
        $this->notifications()->markRead($author, ['ids' => []]);
        $this->pdo->exec("UPDATE notifications SET emailed_at = NOW() WHERE type = 'review.received'");
        self::assertSame(0, $this->notifications()->sendPendingEmails());
    }
}
