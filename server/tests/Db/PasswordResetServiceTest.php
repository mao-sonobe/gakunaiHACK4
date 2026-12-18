<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\PasswordResetRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\PasswordPolicy;
use Fbp\Service\PasswordResetService;
use Fbp\Service\RateLimiter;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class PasswordResetServiceTest extends DbTestCase
{
    /** @var list<array{to: string, subject: string, body: string}> */
    private array $sent = [];

    private function service(string $now = '2026-12-15 03:00:00', ?Mailer $mailer = null): PasswordResetService
    {
        $config = new Config([
            'app' => ['url' => 'https://fbp.example.test'],
            'limits' => ['password_reset_max' => 3, 'password_reset_window_sec' => 3600, 'password_reset_valid_min' => 60],
        ]);
        $clock = new Clock(new DateTimeImmutable($now));
        $mailer ??= new class ($this->sent) implements Mailer {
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
        return new PasswordResetService(
            new UserRepository($this->pdo),
            new PasswordResetRepository($this->pdo),
            PasswordPolicy::fromFile(10, self::root() . '/resources/common-passwords.txt'),
            new RateLimiter(new RateLimitRepository($this->pdo), $clock),
            $mailer,
            $config,
            $clock,
        );
    }

    private function user(string $email = 'mao@example.com'): int
    {
        return (int)(new UserRepository($this->pdo))->create($email, password_hash('old password 123', PASSWORD_DEFAULT), 'まお', 'campus');
    }

    private function tokenFromMail(int $i = 0): string
    {
        preg_match('/token=([0-9a-f]{64})/', $this->sent[$i]['body'], $m);
        return $m[1];
    }

    private function fieldsOf(callable $fn): array
    {
        try {
            $fn();
        } catch (HttpException $e) {
            return [$e->status, array_keys($e->fields)];
        }
        self::fail('例外が出ませんでした');
    }

    public function test登録があればリンクを送りDBにはトークンのハッシュだけを残す(): void
    {
        $this->user();
        $this->service()->forgot(' MAO@example.com ');
        self::assertCount(1, $this->sent);
        self::assertSame('mao@example.com', $this->sent[0]['to']);
        self::assertStringContainsString('https://fbp.example.test/password/reset?token=', $this->sent[0]['body']);
        $token = $this->tokenFromMail();
        $row = $this->pdo->query('SELECT token_hash, expires_at FROM password_resets')->fetch();
        self::assertSame(hash('sha256', $token), $row['token_hash']);
        self::assertSame('2026-12-15 04:00:00.000', $row['expires_at']);
    }

    public function test登録がなくても同じように終わりメールは送らない(): void
    {
        $this->service()->forgot('nobody@example.com');
        self::assertSame([], $this->sent);
        self::assertSame(0, (int)$this->pdo->query('SELECT COUNT(*) FROM password_resets')->fetchColumn());
    }

    public function testメールを送れなくても登録があると分かる返事にしない(): void
    {
        $this->user();
        $broken = new class implements Mailer {
            public function send(string $to, string $subject, string $body): void
            {
                throw new \RuntimeException('down');
            }
        };
        $this->service(mailer: $broken)->forgot('mao@example.com');
        self::assertSame(1, (int)$this->pdo->query('SELECT COUNT(*) FROM password_resets')->fetchColumn());
    }

    public function test同じアドレスへの送信は上限で止まり登録の有無に関係なく数える(): void
    {
        for ($i = 0; $i < 3; $i++) {
            $this->service()->forgot('nobody@example.com');
        }
        self::assertSame([429, []], $this->fieldsOf(fn () => $this->service()->forgot('nobody@example.com')));
    }

    public function test再設定するとパスワードが変わりほかのセッションとリンクが使えなくなる(): void
    {
        $id = $this->user();
        $this->service()->forgot('mao@example.com');
        $this->service()->forgot('mao@example.com');
        $first = $this->tokenFromMail(0);
        $second = $this->tokenFromMail(1);
        $before = (new UserRepository($this->pdo))->findById($id);

        $this->service('2026-12-15 03:30:00')->reset($second, 'new correct horse battery');

        $after = (new UserRepository($this->pdo))->findById($id);
        self::assertTrue(password_verify('new correct horse battery', (string)$after['password_hash']));
        self::assertSame((int)$before['auth_version'] + 1, (int)$after['auth_version']);
        self::assertNotNull($after['email_verified_at']);
        // 使ったリンクも、前に送ったリンクも使えない
        self::assertSame([422, ['token']], $this->fieldsOf(fn () => $this->service('2026-12-15 03:31:00')->reset($second, 'another good password')));
        self::assertSame([422, ['token']], $this->fieldsOf(fn () => $this->service('2026-12-15 03:31:00')->reset($first, 'another good password')));
    }

    public function test期限切れのリンクと形の違うトークンは断る(): void
    {
        $this->user();
        $this->service()->forgot('mao@example.com');
        $token = $this->tokenFromMail();
        self::assertSame([422, ['token']], $this->fieldsOf(fn () => $this->service('2026-12-15 04:00:01')->reset($token, 'new correct horse battery')));
        self::assertSame([422, ['token', 'password']], $this->fieldsOf(fn () => $this->service()->reset('abc', 'short')));
    }

    public function test規則に合わないパスワードでは何も変えない(): void
    {
        $id = $this->user();
        $this->service()->forgot('mao@example.com');
        $token = $this->tokenFromMail();
        self::assertSame([422, ['password']], $this->fieldsOf(fn () => $this->service()->reset($token, 'short')));
        self::assertTrue(password_verify('old password 123', (string)(new UserRepository($this->pdo))->findById($id)['password_hash']));
        // トークンはまだ使える
        $this->service()->reset($token, 'new correct horse battery');
    }
}
