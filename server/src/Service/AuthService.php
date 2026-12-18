<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Session;

/** 登録・ログイン・ログアウト（docs/04_api.mdの /auth/*、docs/09_security_privacy.mdの2章） */
final class AuthService
{
    private const USER_KEY = 'user_id';
    private const VERSION_KEY = 'auth_version';
    /** ログインした時刻（UNIX秒）。パスワードのない人の本人の確かめ直しに使う（docs/04_api.mdのアカウント情報） */
    private const LOGIN_AT_KEY = 'login_at';
    /** users.display_nameの列の長さ（VARCHAR(50)）。設定がこれより大きくても、保存できない長さは通さない */
    private const DISPLAY_NAME_COLUMN = 50;

    public function __construct(
        private UserRepository $users,
        private RateLimiter $limiter,
        private Session $session,
        private Config $config,
        private Clock $clock,
        private PasswordPolicy $passwords,
    ) {
    }

    /**
     * メールとパスワードで登録する。所属は承認待ちで作り、学内は確認のリンクで、OB・OGは運営の承認で決める（docs/09_security_privacy.mdの2.1）
     * @param bool $requireCampus 在学中を選んだ人。大学のアドレスでなければ断る
     * @param array<string, string> $extraErrors ほかの欄（卒業年度など）の誤り。まとめて返す
     * @return array<string, mixed>
     */
    public function register(string $email, string $password, string $displayName, bool $requireCampus = false, array $extraErrors = []): array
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
        $nameMax = min(self::DISPLAY_NAME_COLUMN, $this->config->int('limits.display_name_max'));
        if ($displayName === '' || mb_strlen($displayName) > $nameMax) {
            $errors['display_name'] = "表示名は1〜{$nameMax}字で書いてください";
        }
        if ($requireCampus && !isset($errors['email']) && $this->affiliationFor($email) !== 'campus') {
            $errors['email'] = '在学中の人は大学のメールアドレスで登録してください';
        }
        $errors += $extraErrors;
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        $conflict = new HttpException(409, 'conflict', 'このメールアドレスはすでに登録されています');
        if ($this->users->emailExists($email)) {
            throw $conflict;
        }
        // メールの持ち主をまだ確かめていないので、大学のアドレスでも学内にはしない（S-12cで確かめる）
        $id = $this->users->create($email, password_hash($password, PASSWORD_DEFAULT), $displayName, 'pending')
            ?? throw $conflict;
        $this->startSession($id);
        return $this->requireUser($id);
    }

    /** @return array<string, mixed> */
    public function login(string $email, string $password): array
    {
        $email = strtolower(trim($email));
        $failed = new HttpException(401, 'unauthenticated', 'メールアドレスかパスワードが違います');
        // DBの照合では「á」や全角の文字でも「a」のユーザーに当たる。書き方を変えて回数制限をすり抜けられないよう、登録できない形は先に断る
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            throw $failed;
        }
        // 同じメールアドレスで15分に5回まで（docs/08_business_rules.mdの5章）
        $bucket = 'login:' . hash('sha256', $email);
        // 先に数えてから確かめる（同時に送られても上限を超えて試せないように）。成功したら消す
        $this->limiter->consume($bucket, $this->config->int('limits.login_max'), $this->config->int('limits.login_window_sec'));
        $user = $this->users->findByEmail($email);
        if ($user === null) {
            // 返事の速さで登録済みか分からないよう、ユーザーがいないときも同じだけ計算する
            password_hash($password, PASSWORD_DEFAULT);
            throw $failed;
        }
        if (!password_verify($password, (string)$user['password_hash'])) {
            throw $failed;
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
        $user = is_int($id) ? $this->users->findById($id) : null;
        // 持ち主の確認でアカウントを取り戻したあとは、前のセッションを使わせない
        return $user !== null && (int)$user['auth_version'] === (int)$this->session->get(self::VERSION_KEY) ? $user : null;
    }

    /** @return array<string, mixed> */
    public function requireCurrentUser(): array
    {
        return $this->currentUser() ?? throw HttpException::unauthenticated();
    }

    /**
     * PATCH /me のプロフィール（FR-AC-04）を確かめ、保存する値を返す。送られた項目だけを変える。
     * ここでは保存しない。メール通知の設定と一緒に送られたとき、どちらかが入力エラーなら何も変えないため
     * @param array<string, mixed> $user @param array<string, mixed> $b
     * @return array{display_name: string, grade: ?int, bio: ?string}
     */
    public function checkProfile(array $user, array $b): array
    {
        $errors = [];
        foreach (['display_name', 'bio'] as $key) {
            // 自己紹介のnullは空と同じ（GET /auth/me は空のときnullを返すので、そのまま送り返せるようにする）
            if (array_key_exists($key, $b) && !is_string($b[$key]) && !($key === 'bio' && $b[$key] === null)) {
                $errors[$key] = '文字で送ってください';
            }
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        $name = array_key_exists('display_name', $b) ? trim($b['display_name']) : (string)$user['display_name'];
        $grade = array_key_exists('grade', $b) ? $b['grade'] : $user['grade'];
        $bio = array_key_exists('bio', $b) ? trim((string)$b['bio']) : (string)$user['bio'];
        $nameMax = $this->config->int('limits.display_name_max');
        $bioMax = $this->config->int('limits.bio_max');
        if ($name === '' || mb_strlen($name) > $nameMax) {
            $errors['display_name'] = "表示名は1〜{$nameMax}字で書いてください";
        }
        // "3.5" や "3年" を通さない。整数か、整数だけの文字列
        $gradeInt = $grade === null ? null : (is_bool($grade) ? false : filter_var($grade, FILTER_VALIDATE_INT));
        if ($grade !== null && ($gradeInt === false || $gradeInt < 1 || $gradeInt > 6)) {
            $errors['grade'] = '学年は1〜6で選んでください';
        }
        if (mb_strlen($bio) > $bioMax) {
            $errors['bio'] = "自己紹介は{$bioMax}字以内で書いてください";
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        return ['display_name' => $name, 'grade' => $gradeInt === false ? null : $gradeInt, 'bio' => $bio === '' ? null : $bio];
    }

    /**
     * checkProfile で確かめた値を保存し、新しいユーザーを返す
     * @param array<string, mixed> $user @param array{display_name: string, grade: ?int, bio: ?string} $profile @return array<string, mixed>
     */
    public function saveProfile(array $user, array $profile): array
    {
        $this->users->updateProfile((int)$user['id'], $profile['display_name'], $profile['grade'], $profile['bio']);
        return $this->requireUser((int)$user['id']);
    }

    /** /admin/* の入口で使う（docs/09_security_privacy.mdの4章） @return array<string, mixed> */
    public function requireAdmin(): array
    {
        $user = $this->requireCurrentUser();
        if (($user['role'] ?? '') !== 'admin') {
            throw HttpException::forbidden();
        }
        return $user;
    }

    /** 外部のサービスで本人を確かめたあとのログイン @return array<string, mixed> */
    public function loginVerified(int $userId): array
    {
        $this->users->recordLogin($userId, $this->clock->now()->format('Y-m-d H:i:s.v'), null);
        $this->startSession($userId);
        return $this->requireUser($userId);
    }

    /** ログインしてから$seconds秒のうちか（パスワードのない人が、メールアドレスやパスワードを変えるとき） */
    public function loggedInWithin(int $seconds): bool
    {
        $at = $this->session->get(self::LOGIN_AT_KEY);
        return is_int($at) && $this->clock->now()->getTimestamp() - $at <= $seconds;
    }

    /**
     * パスワードを変えて auth_version が増えたあと、今のセッションだけは続ける。
     * IDを作り直し、新しい auth_version を覚える。ログインした時刻は変えない
     */
    public function keepSessionAfterReset(int $userId): void
    {
        $loginAt = $this->session->get(self::LOGIN_AT_KEY);
        $this->startSession($userId);
        $this->session->set(self::LOGIN_AT_KEY, $loginAt);
    }

    private function startSession(int $userId): void
    {
        $this->session->regenerate();
        $this->session->set(self::USER_KEY, $userId);
        $this->session->set(self::VERSION_KEY, (int)$this->requireUser($userId)['auth_version']);
        $this->session->set(self::LOGIN_AT_KEY, $this->clock->now()->getTimestamp());
        // ログイン前のCSRFトークンは使わせない
        $this->session->set('csrf_token', null);
    }

    /** @return array<string, mixed> */
    private function requireUser(int $id): array
    {
        return $this->users->findById($id) ?? throw new \RuntimeException('user disappeared');
    }

    public function affiliationFor(string $email): string
    {
        $domain = substr((string)strrchr($email, '@'), 1);
        $campus = array_map('strtolower', (array)$this->config->get('campus_email_domains', []));
        return in_array($domain, $campus, true) ? 'campus' : 'pending';
    }
}
