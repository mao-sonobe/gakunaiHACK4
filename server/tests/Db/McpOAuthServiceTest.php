<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use Fbp\Http\HttpException;
use Fbp\Repository\McpGrantRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Service\McpOAuthException;
use Fbp\Service\McpOAuthService;
use Fbp\Service\RateLimiter;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class McpOAuthServiceTest extends ReviewTestCase
{
    private const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    private const CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
    private const REDIRECT = 'http://localhost:3118/callback';

    private function oauth(): McpOAuthService
    {
        $clock = new Clock(new DateTimeImmutable($this->now));
        return new McpOAuthService(new McpGrantRepository($this->pdo), new RateLimiter(new RateLimitRepository($this->pdo), $clock),
            new Config(['app' => ['url' => 'https://fbp.example']]), $clock);
    }

    private function later(string $by): void
    {
        $this->now = (new DateTimeImmutable($this->now))->modify($by)->format('Y-m-d H:i:s');
    }

    /** @return array<string, string> */
    private function request(): array
    {
        $client = $this->oauth()->register(['client_name' => 'Claude Code', 'redirect_uris' => [self::REDIRECT]]);
        return ['client_id' => $client['client_id'], 'redirect_uri' => self::REDIRECT, 'response_type' => 'code', 'state' => 's',
            'code_challenge' => self::CHALLENGE, 'code_challenge_method' => 'S256', 'resource' => 'https://fbp.example/api/mcp'];
    }

    /** @param array<string, mixed> $user @param array<string, string> $req */
    private function code(array $user, array $req): string
    {
        parse_str((string)parse_url($this->oauth()->decide($user, $req, true), PHP_URL_QUERY), $q);
        self::assertSame(['s', 'https://fbp.example'], [$q['state'], $q['iss']]);
        return $q['code'];
    }

    /** @param array<string, string> $req @return array<string, mixed> */
    private function exchange(array $req, string $code, string $verifier = self::VERIFIER): array
    {
        return $this->oauth()->token(['grant_type' => 'authorization_code', 'code' => $code, 'client_id' => $req['client_id'], 'redirect_uri' => $req['redirect_uri'], 'code_verifier' => $verifier]);
    }

    /** @param callable(): mixed $fn */
    private function assertOAuthError(string $error, callable $fn): void
    {
        try {
            $fn();
            self::fail('エラーになるはず');
        } catch (McpOAuthException $e) {
            self::assertSame($error, $e->error);
        }
    }

    public function test許可するとトークンを受け取れて更新でき切れる(): void
    {
        $u = $this->user('U');
        $req = $this->request();
        self::assertSame(['client_name' => 'Claude Code', 'redirect_host' => 'localhost', 'local' => true], $this->oauth()->describe($req));
        $t = $this->exchange($req, $this->code($u, $req));
        self::assertSame($u['id'], $this->oauth()->userFor($t['access_token'])['id']);
        $this->later('+2 hours');
        self::assertNull($this->oauth()->userFor($t['access_token']));
        $refresh = fn (string $r) => $this->oauth()->token(['grant_type' => 'refresh_token', 'refresh_token' => $r, 'client_id' => $req['client_id']]);
        $t2 = $refresh($t['refresh_token']);
        self::assertNotNull($this->oauth()->userFor($t2['access_token']));
        $list = $this->oauth()->connections($u);
        self::assertSame(['Claude Code', 'localhost'], [$list[0]['name'], $list[0]['host']]);
        // 直後に前のものが来ても切らない。時間がたってから来たら、つながりごと切る
        $this->assertOAuthError('invalid_grant', fn () => $refresh($t['refresh_token']));
        self::assertNotNull($this->oauth()->userFor($t2['access_token']));
        $this->later('+5 minutes');
        $this->assertOAuthError('invalid_grant', fn () => $refresh($t['refresh_token']));
        self::assertNull($this->oauth()->userFor($t2['access_token']));
    }

    public function testcodeは1回だけでPKCEが合わないと使えない(): void
    {
        $u = $this->user('U');
        $req = $this->request();
        $this->assertOAuthError('invalid_grant', fn () => $this->exchange($req, $this->code($u, $req), 'wrong'));
        $code = $this->code($u, $req);
        $t = $this->exchange($req, $code);
        $this->assertOAuthError('invalid_grant', fn () => $this->exchange($req, $code));
        self::assertNull($this->oauth()->userFor($t['access_token']), '2回使われたcodeのトークンは切る');
        $old = $this->code($u, $req);
        $this->later('+6 minutes');
        $this->assertOAuthError('invalid_grant', fn () => $this->exchange($req, $old));
    }

    public function test登録していない戻り先やPKCEなしは画面で止める(): void
    {
        $req = $this->request();
        $u = $this->user('U');
        foreach ([['redirect_uri' => 'https://evil.example/cb'], ['redirect_uri' => 'http://localhost:3118/other'], ['code_challenge_method' => 'plain'],
            ['code_challenge' => ''], ['client_id' => 'x'], ['resource' => 'https://other.example/mcp'], ['response_type' => 'token']] as $bad) {
            try {
                $this->oauth()->decide($u, $bad + $req, true);
                self::fail(json_encode($bad));
            } catch (HttpException $e) {
                self::assertSame(400, $e->status);
            }
        }
        // 自分のパソコンの中なら、ポートは毎回変わってよい
        self::assertTrue($this->oauth()->describe(['redirect_uri' => 'http://localhost:50000/callback'] + $req)['local']);
        self::assertStringContainsString('error=access_denied', $this->oauth()->decide($u, $req, false));
        foreach (['http://evil.example/cb', 'javascript:alert(1)', 'https://a.example/#x', 'myapp://cb'] as $uri) {
            $this->assertOAuthError('invalid_redirect_uri', fn () => $this->oauth()->register(['redirect_uris' => [$uri]]));
        }
    }

    public function test本人だけがつながりを切れる(): void
    {
        $u = $this->user('U');
        $req = $this->request();
        $t = $this->exchange($req, $this->code($u, $req));
        $id = (int)$this->oauth()->connections($u)[0]['id'];
        try {
            $this->oauth()->disconnect($id, $this->user('Other'));
            self::fail('切れないはず');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
        $this->oauth()->disconnect($id, $u);
        self::assertNull($this->oauth()->userFor($t['access_token']));
        self::assertSame([], $this->oauth()->connections($u));
    }
}
