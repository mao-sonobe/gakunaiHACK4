<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Session;

/** 登録・ログイン・ログアウト（docs/04_api.md の /auth/*、docs/09_security_privacy.md の2章） */
final class AuthService
{
    private const USER_KEY = 'user_id';

    public function __construct(
        private UserRepository $users,
        private RateLimiter $limiter,
        private Session $session,
        private Config $config,
        private Clock $clock,
        private PasswordPolicy $passwords,
    ) {
    }

    /** @return array<string, mixed> */
    public function register(string $email, string $password, string $displayName): array
    {
        $email = strtolower(trim($email));
        $displayName = trim($displayName);
        $errors = [];
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 255) {
            $errors['email'] = 'メールアドレスの形を確認してください';
        }
        $pwError = $this->passwords->problem($password);
        if ($pwError !== null) {
            $errors['password'] = $pwError;
        }
        $nameMax = (int)$this->config->get('limits.display_name_max', 50);
        if ($displayName === '' || mb_strlen($displayName) > $nameMax) {
            $errors['display_name'] = "表示名は1〜{$nameMax}字で書いてください";
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        $conflict = new HttpException(409, 'conflict', 'このメールアドレスはすでに登録されています');
        if ($this->users->emailExists($email)) {
            throw $conflict;
        }
        $id = $this->users->create($email, password_hash($password, PASSWORD_DEFAULT), $displayName, $this->affiliationFor($email))
            ?? throw $conflict;
        $this->startSession($id);
        return $this->requireUser($id);
    }

    /** @return array<string, mixed> */
    public function login(string $email, string $password): array
    {
        $email = strtolower(trim($email));
        // 同じメールアドレスで15分に5回まで（docs/08_business_rules.md の5章）
        $bucket = 'login:' . hash('sha256', $email);
        // 先に数えてから確かめる（同時に送られても上限を超えて試せないように）。成功したら消す
        $this->limiter->consume($bucket, (int)$this->config->get('limits.login_max', 5), (int)$this->config->get('limits.login_window_sec', 900));
        $user = $this->users->findByEmail($email);
        if ($user === null || !password_verify($password, (string)$user['password_hash'])) {
            throw new HttpException(401, 'unauthenticated', 'メールアドレスかパスワードが違います');
        }
        $this->limiter->reset($bucket);
        $hash = (string)$user['password_hash'];
        $newHash = password_needs_rehash($hash, PASSWORD_DEFAULT) ? password_hash($password, PASSWORD_DEFAULT) : null;
        $this->users->recordLogin((int)$user['id'], $this->clock->now()->format('Y-m-d H:i:s.v'), $newHash);
        $this->startSession((int)$user['id']);
        return $this->requireUser((int)$user['id']);
    }

    public function logout(): void
    {
        $this->session->clear();
        $this->session->regenerate();
    }

    /** @return array<string, mixed>|null */
    public function currentUser(): ?array
    {
        $id = $this->session->get(self::USER_KEY);
        return is_int($id) ? $this->users->findById($id) : null;
    }

    /** @return array<string, mixed> */
    public function requireCurrentUser(): array
    {
        return $this->currentUser() ?? throw HttpException::unauthenticated();
    }

    /** /admin/* の入口で使う（docs/09_security_privacy.md の4章） @return array<string, mixed> */
    public function requireAdmin(): array
    {
        $user = $this->requireCurrentUser();
        if (($user['role'] ?? '') !== 'admin') {
            throw HttpException::forbidden();
        }
        return $user;
    }

    private function startSession(int $userId): void
    {
        $this->session->regenerate();
        $this->session->set(self::USER_KEY, $userId);
        // ログイン前のCSRFトークンは使わせない
        $this->session->set('csrf_token', null);
    }

    /** @return array<string, mixed> */
    private function requireUser(int $id): array
    {
        return $this->users->findById($id) ?? throw new \RuntimeException('user disappeared');
    }

    private function affiliationFor(string $email): string
    {
        $domain = substr((string)strrchr($email, '@'), 1);
        $campus = array_map('strtolower', (array)$this->config->get('campus_email_domains', []));
        return in_array($domain, $campus, true) ? 'campus' : 'pending';
    }
}
