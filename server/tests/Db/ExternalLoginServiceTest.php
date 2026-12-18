<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\OAuth\GitHubProvider;
use Fbp\OAuth\GoogleProvider;
use Fbp\OAuth\HttpClient;
use Fbp\Repository\IdentityRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\AuthService;
use Fbp\Service\ExternalLoginService;
use Fbp\Service\PasswordPolicy;
use Fbp\Service\RateLimiter;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Session;

final class ExternalLoginServiceTest extends DbTestCase implements HttpClient
{
    private const NOW = '2026-12-17 03:00:00';
    /** @var array<string, mixed> */
    private array $data = [];
    /** @var array<string, mixed> GoogleのIDトークンの中身 */
    private array $claims = [];
    /** @var array<string, mixed> */
    private array $github = [];
    /** @var array<string, string> */
    private array $sent = [];

    public function json(string $url, array $headers = [], ?array $form = null): array
    {
        $this->sent = $form ?? $this->sent;
        return match ($url) {
            'https://oauth2.googleapis.com/token' => ['id_token' => 'h.' . rtrim(strtr(base64_encode((string)json_encode($this->claims)), '+/', '-_'), '=') . '.s'],
            'https://github.com/login/oauth/access_token' => ['access_token' => 'gh'],
            'https://api.github.com/user' => $this->github['user'],
            'https://api.github.com/user/emails' => $this->github['emails'],
            default => throw new \RuntimeException($url),
        };
    }

    private function auth(): AuthService
    {
        $clock = new Clock(new DateTimeImmutable(self::NOW));
        return new AuthService(new UserRepository($this->pdo), new RateLimiter(new RateLimitRepository($this->pdo), $clock), new Session($this->data),
            new Config(['campus_email_domains' => ['stu.example.ac.jp']]), $clock, PasswordPolicy::fromFile(10, self::root() . '/resources/common-passwords.txt'));
    }

    private function login(): ExternalLoginService
    {
        return new ExternalLoginService(['google' => new GoogleProvider('gid', 'gsecret', $this), 'github' => new GitHubProvider('hid', 'hsecret', $this)],
            new IdentityRepository($this->pdo), new UserRepository($this->pdo), $this->auth(), new Session($this->data),
            new Config(['app' => ['url' => 'https://fbp.example']]), new Clock(new DateTimeImmutable(self::NOW)));
    }

    /** Googleの画面まで行って戻る @param array<string, mixed> $claims */
    private function google(string $email, string $sub = '100', array $claims = [], string $returnTo = '/'): string
    {
        parse_str((string)parse_url($this->login()->start('google', $returnTo), PHP_URL_QUERY), $q);
        $this->claims = $claims + ['iss' => 'https://accounts.google.com', 'aud' => 'gid', 'exp' => strtotime(self::NOW . ' UTC') + 600, 'nonce' => $q['nonce'],
            'sub' => $sub, 'email' => $email, 'email_verified' => true, 'hd' => 'stu.example.ac.jp', 'name' => 'S2512345 山田花子'];
        return $this->login()->finish('google', ['state' => $q['state'], 'code' => 'c']);
    }

    public function test初めてなら表示名を確かめてから登録し大学のアドレスは学内になる(): void
    {
        self::assertSame('/register/complete', $this->google('s2512345@stu.example.ac.jp', returnTo: '/connect?client_id=a&state=b'));
        self::assertNull($this->auth()->currentUser());
        self::assertSame(['provider' => 'google', 'email' => 's2512345@stu.example.ac.jp', 'display_name' => 'S2512345 山田花子'], $this->login()->pendingSignup());
        $out = $this->login()->completeSignup('はな');
        self::assertSame(['はな', 'campus', '/connect?client_id=a&state=b'], [$out['user']['display_name'], $out['user']['affiliation'], $out['return_to']]);
        self::assertNotNull($out['user']['email_verified_at']);
        self::assertSame(hash('sha256', $this->sent['code_verifier'], true) !== '', true);
        $this->auth()->logout();
        self::assertSame('/', $this->google('s2512345@stu.example.ac.jp'));
        self::assertSame('はな', $this->auth()->currentUser()['display_name']);
    }

    public function testほかの人が先に作ったかもしれないアカウントは前のパスワードとセッションを使えなくして渡す(): void
    {
        $this->auth()->register('victim@stu.example.ac.jp', 'attacker password 1', 'だれか');
        $attacker = $this->data;
        $this->data = [];
        self::assertSame('/', $this->google('victim@stu.example.ac.jp'));
        self::assertNotNull($this->auth()->currentUser());
        $this->data = $attacker;
        self::assertNull($this->auth()->currentUser());
        $this->expectException(HttpException::class);
        $this->auth()->login('victim@stu.example.ac.jp', 'attacker password 1');
    }

    /** GitHubの画面まで行って戻る */
    private function github(int $id, string $email): string
    {
        $this->github = ['user' => ['id' => $id, 'login' => 'user' . $id], 'emails' => [['email' => $email, 'primary' => true, 'verified' => true]]];
        parse_str((string)parse_url($this->login()->start('github', '/'), PHP_URL_QUERY), $q);
        return $this->login()->finish('github', ['state' => $q['state'], 'code' => 'c']);
    }

    public function test先に作った人がつないでおいたGitHubからは入れなくなる(): void
    {
        $victimId = $this->auth()->register('victim@stu.example.ac.jp', 'attacker password 1', 'だれか')['id'];
        self::assertSame('/', $this->github(66, 'attacker@gmail.com'));
        $this->data = [];
        self::assertSame('/', $this->google('victim@stu.example.ac.jp'));
        self::assertSame($victimId, $this->auth()->currentUser()['id']);
        self::assertSame([['provider' => 'google', 'email' => 'victim@stu.example.ac.jp']], $this->login()->linked(['id' => $victimId]));
        $this->data = [];
        self::assertSame('/register/complete', $this->github(66, 'attacker@gmail.com'));
        self::assertNull($this->auth()->currentUser());
    }

    public function testGitHubの大学のアドレスは承認待ちにしてGoogleで確かめたら学内にする(): void
    {
        self::assertSame('/register/complete', $this->github(9, 'old@stu.example.ac.jp'));
        $user = $this->login()->completeSignup('はな')['user'];
        self::assertSame(['pending', null], [$user['affiliation'], $user['email_verified_at']]);
        $this->data = [];
        self::assertSame('/', $this->google('old@stu.example.ac.jp'));
        $now = $this->auth()->currentUser();
        self::assertSame([$user['id'], 'campus'], [$now['id'], $now['affiliation']]);
        self::assertNotNull($now['email_verified_at']);
    }

    public function testGitHubのメールが同じだけでは前からあるアカウントにつながない(): void
    {
        $this->auth()->register('b@stu.example.ac.jp', 'correct horse battery', 'B');
        $this->data = [];
        self::assertSame('/login?error=email_taken', $this->github(10, 'b@stu.example.ac.jp'));
        self::assertNull($this->auth()->currentUser());
    }

    public function testメールの持ち主を保証できないときと運営のアカウントには勝手につながない(): void
    {
        $this->auth()->register('a@example.com', 'correct horse battery', 'A');
        $this->data = [];
        self::assertSame('/login?error=email_taken', $this->google('a@example.com', claims: ['hd' => '']));
        $this->pdo->exec("UPDATE users SET role = 'admin'");
        self::assertSame('/login?error=email_taken', $this->google('a@example.com'));
        self::assertNull($this->auth()->currentUser());
    }

    public function teststateやnonceが違えば通さない(): void
    {
        $this->login()->start('google', '/');
        self::assertSame('/login?error=expired', $this->login()->finish('google', ['state' => 'x', 'code' => 'c']));
        // 同じ流れは1回しか使えない
        parse_str((string)parse_url($this->login()->start('google', '/'), PHP_URL_QUERY), $q);
        self::assertSame('/login?error=cancelled', $this->login()->finish('google', ['state' => $q['state'], 'error' => 'access_denied']));
        self::assertSame('/login?error=expired', $this->login()->finish('google', ['state' => $q['state'], 'code' => 'c']));
        $this->expectException(\RuntimeException::class);
        $this->google('a@stu.example.ac.jp', claims: ['nonce' => 'x']);
    }

    public function testログイン中ならGitHubをつなげて次からGitHubで入れる(): void
    {
        $u = $this->auth()->register('b@stu.example.ac.jp', 'correct horse battery', 'B');
        $this->github = ['user' => ['id' => 7, 'login' => 'b'], 'emails' => [['email' => 'B@gmail.com', 'primary' => true, 'verified' => true]]];
        $go = function (): string {
            parse_str((string)parse_url($this->login()->start('github', '/mypage'), PHP_URL_QUERY), $q);
            return $this->login()->finish('github', ['state' => $q['state'], 'code' => 'c']);
        };
        self::assertSame('/mypage', $go());
        self::assertSame([['provider' => 'github', 'email' => 'b@gmail.com']], $this->login()->linked($u));
        $this->auth()->logout();
        self::assertSame('/mypage', $go());
        self::assertSame($u['id'], $this->auth()->currentUser()['id']);
        // 同じGitHubを、別の人にはつながない
        $this->data = [];
        $this->auth()->register('c@stu.example.ac.jp', 'correct horse battery', 'C');
        self::assertSame('/mypage?error=already_linked', $go());
    }

    public function testログイン中に大学のGoogleをつなぐとその場で学内になりGitHubや組織でないアカウントではならない(): void
    {
        $u = $this->auth()->register('hana@gmail.com', 'correct horse battery', 'はな');
        self::assertSame('pending', $u['affiliation']);
        // 組織のアカウントでなければ（hdがない）、大学のドメインでも学内にしない
        self::assertSame('/mypage', $this->google('hana@stu.example.ac.jp', '200', ['hd' => ''], '/mypage'));
        self::assertSame('pending', $this->auth()->currentUser()['affiliation']);
        // GitHubの大学のアドレスでも学内にしない
        $this->github = ['user' => ['id' => 8, 'login' => 'h'], 'emails' => [['email' => 'h@stu.example.ac.jp', 'primary' => true, 'verified' => true]]];
        parse_str((string)parse_url($this->login()->start('github', '/mypage'), PHP_URL_QUERY), $q);
        self::assertSame('/mypage', $this->login()->finish('github', ['state' => $q['state'], 'code' => 'c']));
        self::assertSame('pending', $this->auth()->currentUser()['affiliation']);
        // 同じGoogleを、組織のアカウントとしてもう一度通すと、つないだままで学内になる
        self::assertSame('/mypage', $this->google('hana@stu.example.ac.jp', '200', [], '/mypage'));
        $now = $this->auth()->currentUser();
        self::assertSame([$u['id'], 'campus'], [$now['id'], $now['affiliation']]);
    }

    public function testGitHubで確認済みのメールがなければ登録しない(): void
    {
        $this->github = ['user' => ['id' => 8, 'login' => 'x'], 'emails' => [['email' => 'x@stu.example.ac.jp', 'primary' => true, 'verified' => false]]];
        parse_str((string)parse_url($this->login()->start('github', '/'), PHP_URL_QUERY), $q);
        self::assertSame('/login?error=no_email', $this->login()->finish('github', ['state' => $q['state'], 'code' => 'c']));
    }

    public function test戻り先は自分のサイトの中だけ(): void
    {
        foreach (['//evil.example', '/\\evil.example', 'https://evil.example', '', "/a\nb", '/a b'] as $bad) {
            self::assertSame('/', ExternalLoginService::safePath($bad), $bad);
        }
        self::assertSame('/connect?a=1&b=%20', ExternalLoginService::safePath('/connect?a=1&b=%20'));
    }
}
