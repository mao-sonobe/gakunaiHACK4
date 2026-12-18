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

    /** @param array<string, int> $limits */
    private function service(string $now = '2026-12-16 00:00:00', array $limits = []): MemberService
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
            new Config(['app' => ['url' => 'http://localhost:8080'], 'limits' => $limits + ['invites_per_day' => 3]]),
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
            'title' => 'Ofukuro', 'summary' => '家庭の味', 'deploy_url' => 'https://ofukuro.example.app', 'repo_url' => 'https://github.com/mao/ofukuro', 'visibility' => $visibility,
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

    /** 送ったメールのうち、$to宛ての最後のものからトークンを取り出す */
    private function tokenSentTo(string $to): string
    {
        foreach (array_reverse($this->sent) as $mail) {
            if ($mail['to'] === $to && preg_match('#/invites/([0-9a-f]{64})#', $mail['body'], $m) === 1) {
                return $m[1];
            }
        }
        self::fail($to . ' 宛ての招待メールがありません');
    }

    /** @param callable(): mixed $fn */
    private function assertStatus(int $status, callable $fn, string $message = ''): void
    {
        try {
            $fn();
            self::fail('例外が出ませんでした ' . $message);
        } catch (HttpException $e) {
            self::assertSame($status, $e->status, $message);
        }
    }

    public function test招待中も含めて上限の人数までしか招待できず送り直しは数え直す(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $svc = $this->service(limits: ['max_members' => 3, 'invites_per_day' => 10]);
        $svc->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        $first = $this->tokenSentTo('b@stu.example.ac.jp');
        $svc->invite($p['slug'], $owner, ['email' => 'c@stu.example.ac.jp']);
        try {
            $svc->invite($p['slug'], $owner, ['email' => 'd@stu.example.ac.jp']);
            self::fail('上限を超えて招待できました');
        } catch (HttpException $e) {
            self::assertSame(409, $e->status);
            self::assertSame('チームは3人までです', $e->getMessage());
        }

        // 同じ人に送り直すと、前の招待を消してから数えるので送れる。前のURLは使えなくなる
        $svc->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        self::assertSame(2, (int)$this->pdo->query('SELECT COUNT(*) FROM project_invites')->fetchColumn());
        $b = $this->user('b@stu.example.ac.jp', 'けん');
        $this->assertStatus(404, fn () => $svc->accept($first, $b), '前の招待');
        $svc->accept($this->tokenSentTo('b@stu.example.ac.jp'), $b);
        self::assertSame('member', $this->roleOf($p, $b));

        // 期限が切れた招待は数えない
        $this->service('2026-12-23 00:00:01', ['max_members' => 3, 'invites_per_day' => 10])
            ->invite($p['slug'], $owner, ['email' => 'd@stu.example.ac.jp']);
        self::assertSame('d@stu.example.ac.jp', end($this->sent)['to']);
    }

    public function testownerは招待中の一覧を見て取り消せる(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $z = $this->user('z@stu.example.ac.jp', 'ぜっと');
        $other = $this->project($z);
        $out = $this->service()->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        $token = $this->tokenSentTo('b@stu.example.ac.jp');

        self::assertSame([[
            'id' => $out['id'],
            'email' => 'b@stu.example.ac.jp',
            'invited_by' => ['id' => (string)$owner['id'], 'display_name' => 'まお'],
            'expires_at' => '2026-12-23T00:00:00.000Z',
        ]], $this->service()->pending($p['slug'], $owner));
        self::assertSame(6, $this->service()->maxMembers());
        // 期限が切れたものは出さない
        self::assertSame([], $this->service('2026-12-23 00:00:01')->pending($p['slug'], $owner));

        $b = $this->user('b@stu.example.ac.jp', 'けん');
        $this->assertStatus(403, fn () => $this->service()->pending($p['slug'], $b), 'owner以外の一覧');
        // 別の作品のownerが、その作品のslugでこの招待を取り消そうとしても見つからない
        $this->assertStatus(404, fn () => $this->service()->cancel($other['slug'], $z, (int)$out['id']), '別の作品');

        $this->service()->cancel($p['slug'], $owner, (int)$out['id']);
        self::assertSame([], $this->service()->pending($p['slug'], $owner));
        $this->assertStatus(404, fn () => $this->service()->accept($token, $b), '取り消した招待');
        $this->assertStatus(404, fn () => $this->service()->cancel($p['slug'], $owner, (int)$out['id']), '2回目の取り消し');
    }

    public function test招待の中身は招待先を出さず状態とログイン中の人と合うかを返す(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->service()->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        $token = $this->tokenSentTo('b@stu.example.ac.jp');
        $b = $this->user('B@stu.example.ac.jp', 'けん');
        $c = $this->user('c@stu.example.ac.jp');

        $usable = $this->service()->preview($token, null);
        self::assertSame([
            'status' => 'usable',
            'project' => ['slug' => $p['slug'], 'title' => 'Ofukuro'],
            'invited_by' => ['display_name' => 'まお'],
            'expires_at' => '2026-12-23T00:00:00.000Z',
            'matches_you' => null,
        ], $usable);
        self::assertStringNotContainsString('b@stu', json_encode($usable, JSON_THROW_ON_ERROR));
        self::assertTrue($this->service()->preview($token, $b)['matches_you']);
        self::assertFalse($this->service()->preview($token, $c)['matches_you']);

        $expired = $this->service('2026-12-23 00:00:00')->preview($token, null);
        self::assertSame(['expired', null, null], [$expired['status'], $expired['project'], $expired['invited_by']]);

        $this->service()->accept($token, $b);
        self::assertSame('accepted', $this->service()->preview($token, $b)['status']);

        $this->assertStatus(404, fn () => $this->service()->preview('not-a-token', null), '形の違うトークン');
        $this->assertStatus(404, fn () => $this->service()->preview(str_repeat('0', 64), null), 'ないトークン');
        $this->pdo->prepare('UPDATE projects SET deleted_at = NOW(3) WHERE id = ?')->execute([$p['id']]);
        $this->assertStatus(404, fn () => $this->service()->preview($token, $b), '削除した作品');
    }

    public function testメンバーは自分で抜けられるが最後のownerは抜けられない(): void
    {
        $owner = $this->user('a@stu.example.ac.jp');
        $p = $this->project($owner);
        $this->service()->invite($p['slug'], $owner, ['email' => 'b@stu.example.ac.jp']);
        $b = $this->user('b@stu.example.ac.jp', 'けん');
        $this->service()->accept($this->tokenSentTo('b@stu.example.ac.jp'), $b);

        // 作品の一覧と詳細で使うメンバーには役割が入る
        $members = (new ProjectRepository($this->pdo))->membersFor([(int)$p['id']])[(int)$p['id']];
        self::assertSame([['まお', 'owner'], ['けん', 'member']], array_map(static fn ($m) => [$m['display_name'], $m['role']], $members));

        $this->assertStatus(409, fn () => $this->service()->leave($p['slug'], $owner), '最後のowner');
        $this->assertStatus(404, fn () => $this->service()->leave($p['slug'], $this->user('x@stu.example.ac.jp')), 'メンバーでない人');
        $this->service()->leave($p['slug'], $b);
        self::assertNull($this->roleOf($p, $b));
        self::assertSame('owner', $this->roleOf($p, $owner));
    }
}
