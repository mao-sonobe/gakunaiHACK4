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

    private function auth(string $now = '2026-12-15 03:00:00', array $limits = []): AuthService
    {
        $config = new Config(['campus_email_domains' => ['stu.example.ac.jp'], 'limits' => $limits + ['login_max' => 5, 'login_window_sec' => 900]]);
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

    public function test登録した人はメールを確かめるまで承認待ち(): void
    {
        // 大学のアドレスでも、確認のリンクを開くまでは学内にしない（他人のアドレスで学内を名乗れないように）
        $u = $this->auth()->register(' S2512345@STU.example.ac.jp ', 'correct horse battery', 'まお', true);
        self::assertSame('s2512345@stu.example.ac.jp', $u['email']);
        self::assertSame('pending', $u['affiliation']);
        self::assertSame(1, $this->regenerated);
        self::assertSame('pending', $this->auth()->register('ob@example.com', 'correct horse battery', 'OB')['affiliation']);
    }

    public function test在学中を選んだら大学のアドレスでなければ断りほかの欄の誤りとまとめて返す(): void
    {
        try {
            $this->auth()->register('me@gmail.com', 'correct horse battery', '', true, ['graduation_year' => 'x']);
            self::fail('例外が出ませんでした');
        } catch (HttpException $e) {
            self::assertSame(['display_name', 'email', 'graduation_year'], array_keys($e->fields));
            self::assertSame('在学中の人は大学のメールアドレスで登録してください', $e->fields['email']);
        }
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

    public function testログインに成功すると失敗の回数は数え直しになりIDも作り直す(): void
    {
        $this->auth()->register('a@example.com', 'correct horse battery', 'A');
        for ($round = 0; $round < 2; $round++) {
            for ($i = 0; $i < 4; $i++) {
                try {
                    $this->auth()->login('a@example.com', 'wrong password!');
                    self::fail('例外が出ませんでした');
                } catch (HttpException $e) {
                    self::assertSame(401, $e->status);
                }
            }
            $this->auth()->login('a@example.com', 'correct horse battery');
        }
        $before = $this->regenerated;
        $this->auth()->login('a@example.com', 'correct horse battery');
        $this->auth()->logout();
        self::assertSame($before + 2, $this->regenerated);
    }

    public function testメールの書き方を変えても回数制限をすり抜けられない(): void
    {
        $this->auth()->register('a@example.com', 'correct horse battery', 'A');
        // DBの照合ではどちらもa@example.comに当たるが、正しいパスワードでも入れない
        foreach (['á@example.com', 'ａ@example.com'] as $email) {
            try {
                $this->auth()->login($email, 'correct horse battery');
                self::fail('例外が出ませんでした');
            } catch (HttpException $e) {
                self::assertSame(401, $e->status);
            }
        }
    }

    public function test同時の登録で重複したらnullを返す(): void
    {
        $users = new UserRepository($this->pdo);
        self::assertIsInt($users->create('a@example.com', 'h', 'A', 'pending'));
        self::assertNull($users->create('a@example.com', 'h', 'A2', 'pending'));
    }

    public function test表示名の上限は設定を大きくしてもDBの列の長さまで(): void
    {
        $this->expectException(HttpException::class);
        $this->auth(limits: ['display_name_max' => 80])->register('a@example.com', 'correct horse battery', str_repeat('あ', 51));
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
            // 最初の1分の枠（03:00）が期間から外れる03:16まで
            self::assertSame(960, $e->retryAfter);
        }
        try {
            $this->auth('2026-12-15 03:14:00')->login('a@example.com', 'correct horse battery');
            self::fail('まだ止まるはずです');
        } catch (HttpException $e) {
            self::assertSame(120, $e->retryAfter);
        }
        // 15分たてば、正しいパスワードで入れる
        self::assertSame('A', $this->auth('2026-12-15 03:16:00')->login('a@example.com', 'correct horse battery')['display_name']);
    }

    public function testプロフィールは確かめてから保存し入力エラーなら何も変えない(): void
    {
        $auth = $this->auth('2026-12-15 03:00:00', ['display_name_max' => 50, 'bio_max' => 300]);
        $u = $auth->register('s2512345@stu.example.ac.jp', 'correct horse battery', 'まお');
        foreach ([['display_name' => ['x']], ['bio' => 1], ['grade' => '3.5'], ['grade' => 7], ['grade' => true], ['display_name' => null], ['display_name' => ' ']] as $bad) {
            try {
                $auth->checkProfile($u, $bad);
                self::fail('入力エラーになるはず：' . json_encode($bad));
            } catch (HttpException $e) {
                self::assertSame(422, $e->status);
            }
        }
        $saved = $auth->saveProfile($u, $auth->checkProfile($u, ['grade' => '3', 'bio' => ' よろしく ']));
        self::assertSame('まお', $saved['display_name']);
        self::assertSame(3, (int)$saved['grade']);
        self::assertSame('よろしく', $saved['bio']);
        self::assertNull($auth->checkProfile($saved, ['bio' => ''])['bio']);
        self::assertNull($auth->checkProfile($saved, ['bio' => null])['bio']);
    }
}
