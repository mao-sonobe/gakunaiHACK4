<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\AuthService;
use Fbp\Service\PasswordPolicy;
use Fbp\Service\RateLimiter;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Session;

final class AuthServiceTest extends DbTestCase
{
    /** @var array<string, mixed> */
    private array $data = [];
    private int $regenerated = 0;

    private function auth(string $now = '2026-12-15 03:00:00'): AuthService
    {
        $config = new Config(['campus_email_domains' => ['stu.example.ac.jp'], 'limits' => ['login_max' => 5, 'login_window_sec' => 900]]);
        $clock = new Clock(new DateTimeImmutable($now));
        return new AuthService(
            new UserRepository($this->pdo),
            new RateLimiter(new RateLimitRepository($this->pdo), $clock),
            new Session($this->data, function (): void {
                $this->regenerated++;
            }),
            $config,
            $clock,
            PasswordPolicy::fromFile(10, self::root() . '/resources/common-passwords.txt'),
        );
    }

    public function test大学のドメインは学内それ以外は承認待ち(): void
    {
        $u = $this->auth()->register(' S2512345@STU.example.ac.jp ', 'correct horse battery', 'まお');
        self::assertSame('s2512345@stu.example.ac.jp', $u['email']);
        self::assertSame('campus', $u['affiliation']);
        self::assertSame(1, $this->regenerated);
        self::assertSame('pending', $this->auth()->register('ob@example.com', 'correct horse battery', 'OB')['affiliation']);
    }

    public function test入力の誤りは項目ごとに返す(): void
    {
        try {
            $this->auth()->register('not-an-email', 'password123', '');
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(422, $e->status);
            self::assertSame(['email', 'password', 'display_name'], array_keys($e->fields));
        }
    }

    public function test同じメールアドレスは409(): void
    {
        $this->auth()->register('a@example.com', 'correct horse battery', 'A');
        $this->expectExceptionObject(new HttpException(409, 'conflict', 'このメールアドレスはすでに登録されています'));
        $this->auth()->register('A@example.com', 'correct horse battery', 'A2');
    }

    public function testログインとログアウト(): void
    {
        $this->auth()->register('a@example.com', 'correct horse battery', 'A');
        $this->data = [];
        $auth = $this->auth();
        self::assertNull($auth->currentUser());
        self::assertSame('A', $auth->login('A@example.com', 'correct horse battery')['display_name']);
        self::assertSame('A', $auth->currentUser()['display_name'] ?? null);
        $auth->logout();
        self::assertNull($auth->currentUser());
    }

    public function testログイン失敗は15分に5回まで(): void
    {
        $this->auth()->register('a@example.com', 'correct horse battery', 'A');
        for ($i = 0; $i < 5; $i++) {
            try {
                $this->auth()->login('a@example.com', 'wrong password!');
            } catch (HttpException $e) {
                self::assertSame(401, $e->status);
            }
        }
        try {
            $this->auth()->login('a@example.com', 'correct horse battery');
            self::fail('6回目は止まるはずです');
        } catch (HttpException $e) {
            self::assertSame(429, $e->status);
        }
        // 15分たてば、正しいパスワードで入れる
        self::assertSame('A', $this->auth('2026-12-15 03:16:00')->login('a@example.com', 'correct horse battery')['display_name']);
    }
}
