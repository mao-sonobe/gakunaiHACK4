<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\EmailChangeRepository;
use Fbp\Repository\PasswordResetRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\AccountService;
use Fbp\Service\AuthService;
use Fbp\Service\PasswordPolicy;
use Fbp\Service\RateLimiter;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Session;

/** S-22 アカウント情報（docs/04_api.mdのアカウント情報） */
final class AccountServiceTest extends DbTestCase
{
    /** @var array<string, mixed> */
    private array $session = [];
    /** @var list<array{to: string, subject: string, body: string}> */
    private array $sent = [];
    private string $dir;
    private AuthService $auth;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir() . '/fbp-avatar-' . bin2hex(random_bytes(4));
        mkdir($this->dir);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir . '/avatars/*') ?: [] as $f) {
            unlink($f);
        }
        @rmdir($this->dir . '/avatars');
        @rmdir($this->dir);
        parent::tearDown();
    }

    private function service(string $now = '2026-12-15 03:00:00'): AccountService
    {
        $config = new Config([
            'app' => ['url' => 'https://fbp.example.test'],
            'limits' => [
                'login_max' => 5, 'login_window_sec' => 900,
                'email_change_max' => 3, 'email_change_window_sec' => 3600, 'email_change_valid_min' => 60,
                'reauth_window_sec' => 600,
                'avatar_upload_max_bytes' => 1024 * 1024, 'avatar_per_hour' => 10, 'avatar_size' => 256,
                'screenshot_max_pixels' => 8000000,
            ],
        ]);
        $clock = new Clock(new DateTimeImmutable($now));
        $limiter = new RateLimiter(new RateLimitRepository($this->pdo), $clock);
        $policy = PasswordPolicy::fromFile(10, self::root() . '/resources/common-passwords.txt');
        $this->auth = new AuthService(new UserRepository($this->pdo), $limiter, new Session($this->session), $config, $clock, $policy);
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
        return new AccountService(
            new UserRepository($this->pdo),
            new EmailChangeRepository($this->pdo),
            new PasswordResetRepository($this->pdo),
            $this->auth,
            $policy,
            $limiter,
            $mailer,
            $config,
            $clock,
            $this->dir,
        );
    }

    /** @return array<string, mixed> */
    private function user(string $email = 'mao@example.com', bool $passwordSet = true): array
    {
        $users = new UserRepository($this->pdo);
        $id = (int)$users->create($email, password_hash('old password 123', PASSWORD_DEFAULT), 'まお', 'campus', $passwordSet);
        return $users->findById($id) ?? [];
    }

    /** @return array<string, mixed> */
    private function fresh(array $u): array
    {
        return (new UserRepository($this->pdo))->findById((int)$u['id']) ?? [];
    }

    private function tokenFromMail(int $i = 0): string
    {
        preg_match('/token=([0-9a-f]{64})/', $this->sent[$i]['body'], $m);
        return $m[1];
    }

    /** @return array{0: int, 1: string, 2: list<string>} */
    private function errorOf(callable $fn): array
    {
        try {
            $fn();
        } catch (HttpException $e) {
            return [$e->status, $e->errorCode, array_keys($e->fields)];
        }
        self::fail('例外が出ませんでした');
    }

    public function testメールアドレスはリンクを開くまで変わらず開いたら変わって前のアドレスに知らせる(): void
    {
        $u = $this->user();
        $svc = $this->service();
        $sent = $svc->requestEmailChange($u, ' Hanako@Example.AC.jp ', 'old password 123');
        self::assertSame('hanako@example.ac.jp', $sent['email']);
        self::assertSame('hanako@example.ac.jp', $this->sent[0]['to']);
        self::assertStringContainsString('https://fbp.example.test/email-change/confirm?token=', $this->sent[0]['body']);
        self::assertSame('mao@example.com', $this->fresh($u)['email']);
        // DBにはトークンそのものを残さない
        $token = $this->tokenFromMail();
        self::assertSame(0, (int)$this->pdo->query("SELECT COUNT(*) FROM email_changes WHERE token_hash = '{$token}'")->fetchColumn());

        $after = $this->service('2026-12-15 03:30:00')->confirmEmailChange($u, $token);
        self::assertSame('hanako@example.ac.jp', $after['email']);
        self::assertNotNull($after['email_verified_at']);
        self::assertSame('campus', $after['affiliation']);
        self::assertSame('mao@example.com', $this->sent[1]['to']);
        self::assertStringContainsString('ha***@example.ac.jp', $this->sent[1]['body']);
        // 同じリンクは2回使えない
        self::assertSame([400, 'invalid_token', []], $this->errorOf(fn () => $this->service()->confirmEmailChange($this->fresh($u), $token)));
    }

    public function testメールアドレスの変更は期限切れと他人のリンクと前のリンクを通さない(): void
    {
        $u = $this->user();
        $other = $this->user('other@example.com');
        $this->service()->requestEmailChange($u, 'first@example.com', 'old password 123');
        $first = $this->tokenFromMail(0);
        $this->service()->requestEmailChange($u, 'second@example.com', 'old password 123');
        $second = $this->tokenFromMail(1);
        // 新しく頼んだら、前に送ったリンクは使えない
        self::assertSame([400, 'invalid_token', []], $this->errorOf(fn () => $this->service()->confirmEmailChange($u, $first)));
        // ほかの人のリンクは404
        self::assertSame(404, $this->errorOf(fn () => $this->service()->confirmEmailChange($other, $second))[0]);
        // 1時間を過ぎたら使えない
        self::assertSame([400, 'invalid_token', []], $this->errorOf(fn () => $this->service('2026-12-15 04:01:00')->confirmEmailChange($u, $second)));
        self::assertSame('mao@example.com', $this->fresh($u)['email']);
    }

    public function testメールアドレスの変更は入力と今のパスワードと回数を確かめる(): void
    {
        $u = $this->user();
        $this->user('taken@example.com');
        $svc = $this->service();
        self::assertSame([422, 'validation_failed', ['email']], $this->errorOf(fn () => $svc->requestEmailChange($u, 'not-an-email', 'old password 123')));
        self::assertSame([422, 'validation_failed', ['email']], $this->errorOf(fn () => $svc->requestEmailChange($u, 'MAO@example.com', 'old password 123')));
        self::assertSame([422, 'validation_failed', ['email']], $this->errorOf(fn () => $svc->requestEmailChange($u, 'taken@example.com', 'old password 123')));
        self::assertSame([422, 'validation_failed', ['current_password']], $this->errorOf(fn () => $svc->requestEmailChange($u, 'new@example.com', 'wrong password')));
        for ($i = 0; $i < 3; $i++) {
            $svc->requestEmailChange($u, "new{$i}@example.com", 'old password 123');
        }
        self::assertSame(429, $this->errorOf(fn () => $svc->requestEmailChange($u, 'new9@example.com', 'old password 123'))[0]);
        self::assertCount(3, $this->sent);
    }

    public function test今のパスワードの間違いはログインの失敗と同じに数える(): void
    {
        $u = $this->user();
        $svc = $this->service();
        for ($i = 0; $i < 5; $i++) {
            $this->errorOf(fn () => $svc->changePassword($u, 'wrong password', 'brand new password 1'));
        }
        // 正しいパスワードでも、上限を超えたら待ってもらう
        self::assertSame(429, $this->errorOf(fn () => $svc->changePassword($u, 'old password 123', 'brand new password 1'))[0]);
    }

    public function testパスワードを変えるとほかのセッションとAIのつなぎを切り今のセッションは続く(): void
    {
        $u = $this->user();
        $this->pdo->prepare("INSERT INTO mcp_tokens (user_id, name, token_hash, created_at) VALUES (?, 'claude', ?, '2026-12-01 00:00:00')")
            ->execute([$u['id'], str_repeat('a', 64)]);
        $svc = $this->service();
        $this->auth->loginVerified((int)$u['id']);
        $before = (int)$u['auth_version'];

        self::assertSame([422, 'validation_failed', ['password']], $this->errorOf(fn () => $svc->changePassword($u, 'old password 123', 'short')));
        $after = $svc->changePassword($u, 'old password 123', 'brand new password 1');
        self::assertSame($before + 1, (int)$after['auth_version']);
        self::assertTrue(password_verify('brand new password 1', (string)$after['password_hash']));
        self::assertSame(0, (int)$this->pdo->query('SELECT COUNT(*) FROM mcp_tokens WHERE revoked_at IS NULL')->fetchColumn());
        // 今のセッションは新しい auth_version を覚えているので、そのまま使える
        self::assertSame((int)$u['id'], (int)($this->auth->currentUser()['id'] ?? 0));
    }

    public function testパスワードのない人はログインしてから10分のうちだけ変えられる(): void
    {
        $u = $this->user('google@example.com', false);
        $this->service('2026-12-15 03:00:00');
        $this->auth->loginVerified((int)$u['id']);

        $after = $this->service('2026-12-15 03:09:00')->changePassword($u, null, 'brand new password 1');
        self::assertSame(1, (int)$after['password_set']);

        $v = $this->user('github@example.com', false);
        $this->service('2026-12-15 03:00:00');
        $this->auth->loginVerified((int)$v['id']);
        self::assertSame([403, 'reauth_required', []], $this->errorOf(fn () => $this->service('2026-12-15 03:11:00')->requestEmailChange($v, 'new@example.com', null)));
    }

    public function testプロフィール画像は正方形のJPEGにして保存し外せる(): void
    {
        $u = $this->user();
        $img = imagecreatetruecolor(400, 300);
        $tmp = tempnam(sys_get_temp_dir(), 'fbp');
        imagepng($img, $tmp);
        $svc = $this->service();

        $out = $svc->uploadAvatar($u, ['error' => UPLOAD_ERR_OK, 'size' => filesize($tmp), 'tmp_name' => $tmp]);
        self::assertMatchesRegularExpression('#^/api/files/avatars/' . $u['id'] . '\.jpg\?v=\d+$#', (string)$out['avatar_url']);
        $file = $svc->avatarFile((int)$u['id']);
        $info = getimagesize($file);
        self::assertSame([256, 256, IMAGETYPE_JPEG], [$info[0], $info[1], $info[2]]);

        file_put_contents($tmp, 'not an image');
        self::assertSame([422, 'validation_failed', ['image']], $this->errorOf(fn () => $svc->uploadAvatar($u, ['error' => UPLOAD_ERR_OK, 'size' => 12, 'tmp_name' => $tmp])));
        unlink($tmp);

        $svc->removeAvatar($u);
        self::assertNull($this->fresh($u)['avatar_path']);
        self::assertSame(404, $this->errorOf(fn () => $svc->avatarFile((int)$u['id']))[0]);
    }
}
