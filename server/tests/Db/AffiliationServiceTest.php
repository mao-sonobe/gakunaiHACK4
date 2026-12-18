<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\AffiliationRepository;
use Fbp\Repository\NotificationRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\AffiliationService;
use Fbp\Service\NotificationService;
use Fbp\Service\RateLimiter;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class AffiliationServiceTest extends DbTestCase
{
    /** @var list<array{to: string, subject: string, body: string}> */
    private array $sent = [];

    private function service(string $now = '2026-12-18 03:00:00'): AffiliationService
    {
        $config = new Config([
            'app' => ['url' => 'https://fbp.example.test'],
            'campus_email_domains' => ['stu.example.ac.jp'],
            'limits' => ['campus_verify_per_hour' => 3, 'campus_verify_ttl_sec' => 3600],
        ]);
        $clock = new Clock(new DateTimeImmutable($now));
        $mailer = new class ($this->sent) implements Mailer {
            /** @var list<array{to: string, subject: string, body: string}> */
            private array $sent;

            /** @param list<array{to: string, subject: string, body: string}> $sent */
            public function __construct(array &$sent)
            {
                $this->sent = &$sent;
            }

            public function send(string $to, string $subject, string $body): void
            {
                $this->sent[] = ['to' => $to, 'subject' => $subject, 'body' => $body];
            }
        };
        return new AffiliationService(
            new AffiliationRepository($this->pdo),
            new UserRepository($this->pdo),
            new NotificationService(new NotificationRepository($this->pdo), $mailer, $config, $clock),
            new SettingsRepository($this->pdo),
            new RateLimiter(new RateLimitRepository($this->pdo), $clock),
            $mailer,
            $config,
            $clock,
        );
    }

    /** @return array<string, mixed> */
    private function user(string $email, string $role = 'member'): array
    {
        $users = new UserRepository($this->pdo);
        $id = (int)$users->create($email, 'x', 'まお', 'pending');
        if ($role === 'admin') {
            $this->pdo->exec("UPDATE users SET role = 'admin' WHERE id = {$id}");
        }
        return $users->findById($id);
    }

    private function tokenFromMail(int $i = 0): string
    {
        preg_match('/token=([0-9a-f]{64})/', $this->sent[$i]['body'], $m);
        return $m[1];
    }

    /** @return list<string> */
    private function notificationTypes(int $userId): array
    {
        return array_column((new NotificationRepository($this->pdo))->listFor($userId, 50, null), 'type');
    }

    public function test大学のアドレスに届いたリンクで学内になる(): void
    {
        $u = $this->user('mao@gmail.com');
        $out = $this->service()->sendCampusVerification($u, ' S2512345@STU.example.ac.jp ');
        self::assertSame('s2512345@stu.example.ac.jp', $out['email']);
        self::assertSame('s2512345@stu.example.ac.jp', $this->sent[0]['to']);
        self::assertStringContainsString('https://fbp.example.test/verify/campus?token=', $this->sent[0]['body']);

        $after = $this->service()->confirmCampus($u, $this->tokenFromMail());
        self::assertSame('campus', $after['affiliation']);
        // 同じリンクは2回使えない
        try {
            $this->service()->confirmCampus($u, $this->tokenFromMail());
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(400, $e->status);
        }
    }

    public function test大学のドメインでなければ送らず期限切れやほかの人のトークンは使えない(): void
    {
        $u = $this->user('mao@gmail.com');
        try {
            $this->service()->sendCampusVerification($u, 'mao@gmail.com');
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(['email'], array_keys($e->fields));
        }
        $this->service()->sendCampusVerification($u, 'a@stu.example.ac.jp');
        $other = $this->user('other@gmail.com');
        foreach ([[$other, '2026-12-18 03:10:00'], [$u, '2026-12-18 04:01:00']] as [$who, $at]) {
            try {
                $this->service($at)->confirmCampus($who, $this->tokenFromMail());
                self::fail('例外が出ませんでした');
            } catch (HttpException $e) {
                self::assertSame(400, $e->status);
            }
        }
        self::assertSame('pending', (new UserRepository($this->pdo))->findById((int)$u['id'])['affiliation']);
    }

    public function testメールを開いたブラウザでログインしていなくてもトークンだけで本人のアカウントを確かめる(): void
    {
        $u = $this->user('mao@gmail.com');
        $this->service()->sendCampusVerification($u, 's2512345@stu.example.ac.jp');
        $after = $this->service()->confirmCampus(null, $this->tokenFromMail());
        self::assertSame((int)$u['id'], (int)$after['id']);
        self::assertSame('campus', (new UserRepository($this->pdo))->findById((int)$u['id'])['affiliation']);
        try {
            $this->service()->confirmCampus(null, $this->tokenFromMail());
            self::fail('同じリンクを2回使えました');
        } catch (HttpException $e) {
            self::assertSame(400, $e->status);
        }
    }

    public function test確認のメールは1時間に3回まで(): void
    {
        $u = $this->user('mao@gmail.com');
        for ($i = 0; $i < 3; $i++) {
            $this->service()->sendCampusVerification($u, 'a@stu.example.ac.jp');
        }
        try {
            $this->service()->sendCampusVerification($u, 'a@stu.example.ac.jp');
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(429, $e->status);
        }
    }

    public function testOBOGの申請を運営が承認するとOBOGになり本人に知らせる(): void
    {
        $admin = $this->user('admin@example.com', 'admin');
        $u = $this->user('ob@gmail.com');
        [$alumni, $errors] = $this->service()->checkAlumni(['alumni_name' => ' 佐藤 花子 ', 'graduation_year' => '2024']);
        self::assertSame([], $errors);
        $app = $this->service()->applyAlumni($u, $alumni);
        self::assertSame(['佐藤 花子', 2024, 'pending'], [$app['name'], $app['graduation_year'], $app['status']]);
        self::assertContains('admin.alumni_application', $this->notificationTypes((int)$admin['id']));
        // 申請中にもう一度は送れない
        try {
            $this->service()->applyAlumni($u, $alumni);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(409, $e->status);
        }

        $list = $this->service()->applications(['status' => 'pending']);
        self::assertSame(1, $list['meta']['total']);
        self::assertSame('ob@gmail.com', $list['data'][0]['user']['email']);

        $this->service()->approve((int)$app['id'], $admin);
        self::assertSame('alumni', (new UserRepository($this->pdo))->findById((int)$u['id'])['affiliation']);
        self::assertContains('alumni.approved', $this->notificationTypes((int)$u['id']));
        // 審査はやり直せない
        try {
            $this->service()->reject((int)$app['id'], $admin, '理由');
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(409, $e->status);
        }
    }

    public function test断るときは理由が要り断られたらもう一度申請できる(): void
    {
        $admin = $this->user('admin@example.com', 'admin');
        $u = $this->user('ob@gmail.com');
        [$alumni] = $this->service()->checkAlumni(['alumni_name' => '佐藤', 'graduation_year' => 2020]);
        $app = $this->service()->applyAlumni($u, $alumni);
        try {
            $this->service()->reject((int)$app['id'], $admin, ' ');
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(['reason'], array_keys($e->fields));
        }
        $this->service()->reject((int)$app['id'], $admin, '卒業生の名簿で見つかりませんでした');
        $mine = $this->service()->myApplication($u);
        self::assertSame(['rejected', '卒業生の名簿で見つかりませんでした'], [$mine['status'], $mine['reject_reason']]);
        self::assertSame('pending', (new UserRepository($this->pdo))->findById((int)$u['id'])['affiliation']);
        self::assertSame('pending', $this->service()->applyAlumni($u, $alumni)['status']);
    }

    public function test卒業年度と名前の誤りを返す(): void
    {
        [$alumni, $errors] = $this->service()->checkAlumni(['alumni_name' => '', 'graduation_year' => 2030]);
        self::assertNull($alumni);
        self::assertSame(['alumni_name', 'graduation_year'], array_keys($errors));
    }

    public function testレビューが設定の数以上届いた人は光る(): void
    {
        $u = $this->user('mao@gmail.com');
        $this->pdo->exec("INSERT INTO projects (slug, title, summary, deploy_url, widget_key, created_by, review_count)
            VALUES ('a', 'A', 's', 'https://a.example', REPEAT('a', 32), {$u['id']}, 4)");
        $this->pdo->exec("INSERT INTO project_members (project_id, user_id, role) VALUES (LAST_INSERT_ID(), {$u['id']}, 'owner')");
        (new SettingsRepository($this->pdo))->set('badge.popular_reviews', 5);
        self::assertFalse($this->service()->isPopular((int)$u['id']));
        (new SettingsRepository($this->pdo))->set('badge.popular_reviews', 4);
        self::assertTrue($this->service()->isPopular((int)$u['id']));
    }
}
