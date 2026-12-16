<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Http\HttpException;
use Fbp\Mail\FileMailer;
use Fbp\Mail\Mailer;
use Fbp\Mail\MailerFactory;
use Fbp\Mail\UnavailableMailer;
use Fbp\Repository\InviteRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UnlockRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\MemberService;
use Fbp\Service\ProjectService;
use Fbp\Service\RateLimiter;
use Fbp\Service\UnlockService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class MemberServiceTest extends DbTestCase
{
    /** @var list<array{to: string, subject: string, body: string}> */
    private array $sent = [];

    private function service(string $now = '2026-12-16 00:00:00'): MemberService
    {
        $mailer = new class ($this->sent) implements Mailer {
            /** @param list<array<string, string>> $sent */
            public function __construct(private array &$sent)
            {
            }

            public function send(string $to, string $subject, string $body): void
            {
                $this->sent[] = ['to' => $to, 'subject' => $subject, 'body' => $body];
            }
        };
        $clock = new Clock(new DateTimeImmutable($now, new DateTimeZone('UTC')));
        return new MemberService(
            new ProjectRepository($this->pdo),
            new InviteRepository($this->pdo),
            $mailer,
            new Config(['app' => ['url' => 'http://localhost:8080'], 'limits' => ['invites_per_day' => 3]]),
            $clock,
            new RateLimiter(new RateLimitRepository($this->pdo), $clock),
            new UnlockService(new UnlockRepository($this->pdo), new SettingsRepository($this->pdo)),
        );
    }

    /** @return array<string, mixed> */
    private function user(string $email, string $name = 'まお'): array
    {
        $users = new UserRepository($this->pdo);
        return $users->findById($users->create($email, 'x', $name, 'campus'));
    }

    /** @return array<string, mixed> */
    private function project(array $owner, string $visibility = 'public'): array
    {
        return (new ProjectService(new ProjectRepository($this->pdo), new Config([])))->create($owner, [
            'title' => 'Ofukuro', 'summary' => '家庭の味', 'deploy_url' => 'https://ofukuro.example.app', 'visibility' => $visibility,
        ]);
    }

    private function tokenFromMail(): string
    {
        self::assertCount(1, $this->sent);
        self::assertSame(1, preg_match('#/invites/([0-9a-f]{64})#', $this->sent[0]['body'], $m));
        return $m[1];
    }

    private function roleOf(array $project, array $user): ?string
    {
        return (new ProjectRepository($this->pdo))->memberRole((int)$project['id'], (int)$user['id']);
    }

    public function test招待メールのURLから招待を受けるとメンバーになる(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $out = $this->service()->invite($p['slug'], $owner, ['email' => ' B@Stu.Example.ac.jp ']);
        self::assertSame('b@stu.example.ac.jp', $out['email']);
        self::assertSame('2026-12-23T00:00:00.000Z', $out['expires_at']);
        self::assertSame('b@stu.example.ac.jp', $this->sent[0]['to']);
        $token = $this->tokenFromMail();

        // DBには生のトークンを入れない
        $stored = $this->pdo->query('SELECT token_hash FROM project_invites')->fetchColumn();
        self::assertSame(hash('sha256', $token), $stored);

        $b = $this->user('b@stu.example.ac.jp', 'けん');
        self::assertSame(['slug' => $p['slug']], $this->service()->accept($token, $b));
        self::assertSame('member', $this->roleOf($p, $b));
    }

    public function test招待は1回しか使えず期限を過ぎると使えない(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->service()->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        $token = $this->tokenFromMail();
        $b = $this->user('b@stu.example.ac.jp');
        $c = $this->user('c@stu.example.ac.jp');

        try {
            $this->service('2026-12-23 00:00:01')->accept($token, $b);
            self::fail('期限切れでも受けられました');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
        // 招待したアドレスと違うアカウントでは受けられない
        try {
            $this->service()->accept($token, $c);
            self::fail('別の人が受けられました');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
        $this->service()->accept($token, $b);
        try {
            $this->service()->accept($token, $b);
            self::fail('2回使えました');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
        self::assertNull($this->roleOf($p, $c));
    }

    public function testowner以外は招待できずメンバーは409で入力の誤りは422(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $other = $this->user('x@stu.example.ac.jp');
        $p = $this->project($owner);
        foreach ([[$other, 'b@stu.example.ac.jp', 403], [$owner, 'not-an-email', 422], [$owner, 'a@stu.example.ac.jp', 409]] as [$u, $email, $status]) {
            try {
                $this->service()->invite($p['slug'], $u, ['email' => $email]);
                self::fail($email . ' で例外が出ませんでした');
            } catch (HttpException $e) {
                self::assertSame($status, $e->status, $email);
            }
        }
        self::assertSame([], $this->sent);
    }

    public function test削除された作品の招待は受けられずメンバーにもならない(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->service()->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        $this->pdo->prepare('UPDATE projects SET deleted_at = NOW(3) WHERE id = ?')->execute([$p['id']]);
        $b = $this->user('b@stu.example.ac.jp');
        try {
            $this->service()->accept($this->tokenFromMail(), $b);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
        self::assertNull($this->roleOf($p, $b));
    }

    public function test招待は1人1日の回数まで(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        for ($i = 0; $i < 3; $i++) {
            $this->service()->invite($p['slug'], $owner, ['email' => "u{$i}@stu.example.ac.jp"]);
        }
        $this->expectExceptionMessage('回数の上限に達しました');
        $this->service()->invite($p['slug'], $owner, ['email' => 'u3@stu.example.ac.jp']);
    }

    public function testメールの設定がなければ本番では送れないと返す(): void
    {
        $clock = new Clock();
        self::assertInstanceOf(UnavailableMailer::class, MailerFactory::make(new Config([]), '/tmp', $clock));
        self::assertInstanceOf(FileMailer::class, MailerFactory::make(new Config(['app' => ['secure_cookie' => false]]), '/tmp', $clock));
        $this->expectException(HttpException::class);
        (new UnavailableMailer())->send('a@example.com', 's', 'b');
    }

    public function test非公開の作品はメンバー以外には404(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner, 'private');
        $this->expectExceptionObject(HttpException::notFound());
        $this->service()->invite($p['slug'], $this->user('x@stu.example.ac.jp'), ['email' => 'b@stu.example.ac.jp']);
    }

    public function testownerはメンバーを外せるが最後のownerは外せない(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->service()->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        $b = $this->user('b@stu.example.ac.jp');
        $this->service()->accept($this->tokenFromMail(), $b);

        try {
            $this->service()->remove($p['slug'], $b, (int)$owner['id']);
            self::fail('memberがownerを外せました');
        } catch (HttpException $e) {
            self::assertSame(403, $e->status);
        }
        try {
            $this->service()->remove($p['slug'], $owner, (int)$owner['id']);
            self::fail('最後のownerを外せました');
        } catch (HttpException $e) {
            self::assertSame(409, $e->status);
        }
        $this->service()->remove($p['slug'], $owner, (int)$b['id']);
        self::assertNull($this->roleOf($p, $b));
    }
}
