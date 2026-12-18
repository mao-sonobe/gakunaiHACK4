<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\OAuth\Profile;
use Fbp\OAuth\Provider;
use Fbp\Repository\IdentityRepository;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Session;

/** GoogleとGitHubのアカウントでのログイン（docs/09_security_privacy.mdの2.1） */
final class ExternalLoginService
{
    private const FLOW = 'external_login';
    private const SIGNUP = 'external_signup';

    /** @param array<string, Provider> $providers */
    public function __construct(
        private array $providers,
        private IdentityRepository $identities,
        private UserRepository $users,
        private AuthService $auth,
        private Session $session,
        private Config $config,
        private Clock $clock,
    ) {
    }

    /** @return array{google: bool, github: bool} */
    public function available(): array
    {
        return ['google' => isset($this->providers['google']), 'github' => isset($this->providers['github'])];
    }

    /** ログインの画面へのURL。stateなどはセッションに覚えておき、戻ってきたときに確かめる */
    public function start(string $name, string $returnTo): string
    {
        $provider = $this->providers[$name] ?? throw HttpException::notFound();
        $flow = [
            'provider' => $name,
            'state' => bin2hex(random_bytes(32)),
            'nonce' => bin2hex(random_bytes(32)),
            'verifier' => bin2hex(random_bytes(32)),
            'return_to' => self::safePath($returnTo),
            // ログイン中に始めたら、そのアカウントにつなぐ
            'user_id' => isset(($this->auth->currentUser() ?? [])['id']) ? (int)$this->auth->currentUser()['id'] : null,
            'expires' => $this->clock->now()->getTimestamp() + $this->config->int('limits.oauth_state_ttl_sec'),
        ];
        $this->session->set(self::FLOW, $flow);
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $flow['verifier'], true)), '+/', '-_'), '=');
        return $provider->authorizeUrl($this->redirectUri($name), $flow['state'], $flow['nonce'], $challenge);
    }

    /**
     * 戻ってきたときの処理。次に開く画面のパスを返す
     * @param array<string, string> $query
     */
    public function finish(string $name, array $query): string
    {
        $flow = $this->session->get(self::FLOW);
        $this->session->set(self::FLOW, null);
        if (!is_array($flow) || $flow['provider'] !== $name || $flow['expires'] < $this->clock->now()->getTimestamp()
            || !hash_equals($flow['state'], (string)($query['state'] ?? ''))) {
            return '/login?error=expired';
        }
        $back = static fn (string $error): string => ($flow['user_id'] === null ? '/login' : '/mypage') . '?error=' . $error
            . ($flow['user_id'] === null && $flow['return_to'] !== '/' ? '&return_to=' . rawurlencode($flow['return_to']) : '');
        if (($query['code'] ?? '') === '') {
            return $back('cancelled');
        }
        $provider = $this->providers[$name] ?? throw HttpException::notFound();
        $profile = $provider->fetchProfile($query['code'], $this->redirectUri($name), $flow['nonce'], $flow['verifier'], $this->clock->now()->getTimestamp());

        $known = $this->identities->userId($name, $profile->subject);
        if ($flow['user_id'] !== null) {
            $current = $this->auth->currentUser();
            if ($current === null || (int)$current['id'] !== $flow['user_id']) {
                return $back('expired');
            }
            if ($known !== (int)$current['id']
                && ($known !== null || !$this->identities->link((int)$current['id'], $name, $profile->subject, $profile->email))) {
                return $back('already_linked');
            }
            $this->approveCampusBy((int)$current['id'], $profile);
            return $flow['return_to'];
        }
        if ($known !== null) {
            if ($this->users->findById($known) === null) {
                return $back('unavailable');
            }
            $this->auth->loginVerified($known);
            return $flow['return_to'];
        }
        if (!filter_var($profile->email, FILTER_VALIDATE_EMAIL) || mb_strlen($profile->email) > 255) {
            return $back('no_email');
        }
        if ($this->users->emailExists($profile->email)) {
            return $this->claimExisting($name, $profile) ? $flow['return_to'] : $back('email_taken');
        }
        $this->session->set(self::SIGNUP, [
            'provider' => $name,
            'subject' => $profile->subject,
            'email' => $profile->email,
            'trusted' => $profile->emailTrusted,
            'name' => mb_substr(trim($profile->name), 0, $this->config->int('limits.display_name_max')),
            'return_to' => $flow['return_to'],
            'expires' => $this->clock->now()->getTimestamp() + $this->config->int('limits.oauth_signup_ttl_sec'),
        ]);
        return '/register/complete';
    }

    /** 初めての人の、登録の前の確認に出す内容 @return array<string, mixed> */
    public function pendingSignup(): array
    {
        $s = $this->signup();
        return ['provider' => $s['provider'], 'email' => $s['email'], 'display_name' => $s['name']];
    }

    /** 表示名を決めて登録する @return array{user: array<string, mixed>, return_to: string} */
    public function completeSignup(string $displayName): array
    {
        $s = $this->signup();
        $displayName = trim($displayName);
        $max = min(50, $this->config->int('limits.display_name_max'));
        if ($displayName === '' || mb_strlen($displayName) > $max) {
            throw HttpException::validation(['display_name' => "表示名は1〜{$max}字で書いてください"]);
        }
        $affiliation = $s['trusted'] ? $this->auth->affiliationFor($s['email']) : 'pending';
        $id = $this->identities->transaction(function () use ($s, $displayName, $affiliation): int {
            $conflict = new HttpException(409, 'conflict', 'このアカウントはすでに登録されています。ログインし直してください');
            $id = $this->users->create($s['email'], self::unusablePassword(), $displayName, $affiliation, false) ?? throw $conflict;
            if (!$this->identities->link($id, $s['provider'], $s['subject'], $s['email'])) {
                throw $conflict;
            }
            if ($s['trusted']) {
                $this->users->markEmailVerified($id, $this->nowString());
            }
            return $id;
        });
        $this->session->set(self::SIGNUP, null);
        return ['user' => $this->auth->loginVerified($id), 'return_to' => $s['return_to']];
    }

    /** @param array<string, mixed> $user @return list<array{provider: string, email: string}> */
    public function linked(array $user): array
    {
        return $this->identities->listFor((int)$user['id']);
    }

    /**
     * 同じメールアドレスのアカウントがもうあるとき。サービスがメールの持ち主を保証していれば、そのアカウントにつなぐ。
     * メールを確かめていないアカウントは、他人が先に作ったものかもしれないので、前のパスワードなどを使えなくしてから渡す
     */
    private function claimExisting(string $name, Profile $profile): bool
    {
        $user = $this->users->findByEmail($profile->email);
        // 運営アカウントは、パスワードでログインしてからつなぐ
        if ($user === null || !$profile->emailTrusted || $user['role'] === 'admin') {
            return false;
        }
        $id = (int)$user['id'];
        $linked = $this->identities->transaction(function () use ($user, $id, $name, $profile): bool {
            if ($user['email_verified_at'] === null) {
                // 先に作った人がつないでおいたGoogleやGitHubも外す。残すと、パスワードを使えなくしても、そこから入れてしまう
                $this->identities->unlinkAll($id);
            }
            if (!$this->identities->link($id, $name, $profile->subject, $profile->email)) {
                return false;
            }
            if ($this->auth->affiliationFor($profile->email) === 'campus') {
                $this->users->approveAsCampus($id);
            }
            if ($user['email_verified_at'] === null) {
                $this->users->resetAccess($id, self::unusablePassword(), $this->nowString(), false);
                $this->users->markEmailVerified($id, $this->nowString());
            }
            return true;
        });
        if ($linked) {
            $this->auth->loginVerified($id);
        }
        return $linked;
    }

    /**
     * ログインしたまま、大学のGoogleアカウント（組織のアカウント）をつないだら、学内として認証する（S-12の「所属」）。
     * Googleがメールの持ち主を保証しているときだけ。GitHubのアドレスは保証と扱わない（docs/09_security_privacy.md の2.1）
     */
    private function approveCampusBy(int $userId, Profile $profile): void
    {
        if ($profile->emailTrusted && $this->auth->affiliationFor($profile->email) === 'campus') {
            $this->users->approveAsCampus($userId);
        }
    }

    /** @return array{provider: string, subject: string, email: string, trusted: bool, name: string, return_to: string, expires: int} */
    private function signup(): array
    {
        $s = $this->session->get(self::SIGNUP);
        if (!is_array($s) || $s['expires'] < $this->clock->now()->getTimestamp()) {
            throw new HttpException(404, 'not_found', '登録の途中の情報がありません。もう一度ログインからやり直してください');
        }
        return $s;
    }

    private function redirectUri(string $name): string
    {
        return rtrim((string)$this->config->require('app.url'), '/') . "/api/auth/{$name}/callback";
    }

    private function nowString(): string
    {
        return $this->clock->now()->format('Y-m-d H:i:s.v');
    }

    private static function unusablePassword(): string
    {
        return password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT);
    }

    /** ログインのあとに戻すのは、自分のサイトの中だけ（//example.comのような別のサイトには送らない） */
    public static function safePath(string $path): string
    {
        return preg_match('#^/(?![/\\\\])[^\\\\\x00-\x20\x7f]*$#', $path) === 1 ? $path : '/';
    }
}
