<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\EmailChangeRepository;
use Fbp\Repository\PasswordResetRepository;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * アカウント情報（S-22）：メールアドレス、パスワード、プロフィール画像を変える（docs/04_api.mdのアカウント情報）。
 * メールアドレスとパスワードは、本人を確かめ直してから変える（docs/09_security_privacy.mdの2章）。
 * 表示名は今までどおり PATCH /me（AuthService::checkProfile）で変える
 */
final class AccountService
{
    private const DB_TIME = 'Y-m-d H:i:s.v';

    public function __construct(
        private UserRepository $users,
        private EmailChangeRepository $emailChanges,
        private PasswordResetRepository $resets,
        private AuthService $auth,
        private PasswordPolicy $passwords,
        private RateLimiter $limiter,
        private Mailer $mailer,
        private Config $config,
        private Clock $clock,
        private string $uploadDir,
    ) {
    }

    /**
     * POST /me/email：新しいアドレスに確認のメールを送る。リンクを開くまで今のアドレスのまま
     * @param array<string, mixed> $user @return array{email: string, expires_at: string}
     */
    public function requestEmailChange(array $user, string $email, ?string $currentPassword): array
    {
        $email = strtolower(trim($email));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 255) {
            throw HttpException::validation(['email' => 'メールアドレスの形を確認してください']);
        }
        if ($email === strtolower((string)$user['email'])) {
            throw HttpException::validation(['email' => '今のメールアドレスと同じです']);
        }
        $this->confirmIdentity($user, $currentPassword);
        if ($this->users->emailExists($email)) {
            throw HttpException::validation(['email' => 'このメールアドレスはほかのアカウントで使われています']);
        }
        // 他人のアドレスにメールを送り続けられないよう、1人あたりの回数を止める
        $this->limiter->consume(
            'email_change:user:' . $user['id'],
            $this->config->int('limits.email_change_max'),
            $this->config->int('limits.email_change_window_sec'),
        );
        $token = bin2hex(random_bytes(32));
        $minutes = $this->config->int('limits.email_change_valid_min');
        $now = $this->clock->now();
        $expires = $now->modify("+{$minutes} minutes");
        $this->emailChanges->transaction(function () use ($user, $email, $token, $now, $expires): void {
            // 前に送ったリンクは使えなくする
            $this->emailChanges->useAllFor((int)$user['id'], $now->format(self::DB_TIME));
            $this->emailChanges->create((int)$user['id'], $email, hash('sha256', $token), $expires->format(self::DB_TIME));
        });
        $url = rtrim((string)$this->config->get('app.url', ''), '/') . '/email-change/confirm?token=' . $token;
        $this->mailer->send(
            $email,
            'メールアドレスの変更の確認',
            "patch noteのメールアドレスを、このアドレスに変える手続きを受け付けました。\n"
            . "次のURLを開き、「メールアドレスを変える」を押すと変わります（{$minutes}分間有効、1回だけ使えます）。\n\n{$url}\n\n"
            . "心当たりがなければ、このメールは捨ててください。メールアドレスは変わりません。\n",
        );
        return ['email' => $email, 'expires_at' => $expires->format(DATE_ATOM)];
    }

    /**
     * POST /email-change/confirm：トークンでメールアドレスを変える。頼んだ本人がログインしているときだけ
     * @param array<string, mixed> $user @return array<string, mixed> 新しいユーザー
     */
    public function confirmEmailChange(array $user, string $token): array
    {
        $invalid = new HttpException(400, 'invalid_token', 'リンクが正しくないか、期限が切れています。もう一度メールアドレスを変えてください');
        if (preg_match('/^[0-9a-f]{64}$/', $token) !== 1) {
            throw $invalid;
        }
        $userId = (int)$user['id'];
        $oldEmail = (string)$user['email'];
        $now = $this->clock->now()->format(self::DB_TIME);
        $newEmail = $this->emailChanges->transaction(function () use ($token, $now, $userId, $invalid): string {
            $row = $this->emailChanges->lockUsable(hash('sha256', $token), $now) ?? throw $invalid;
            if ((int)$row['user_id'] !== $userId) {
                // ほかの人のリンク。あることも知らせない
                throw HttpException::notFound();
            }
            $newEmail = (string)$row['new_email'];
            if (!$this->users->changeEmail($userId, $newEmail, $now)) {
                throw new HttpException(409, 'conflict', 'このメールアドレスは、その間にほかのアカウントで使われました');
            }
            $this->emailChanges->useAllFor($userId, $now);
            // 前のアドレスに届いた再設定のリンクで入られないようにする
            $this->resets->useAllFor($userId, $now);
            return $newEmail;
        });
        try {
            $this->mailer->send(
                $oldEmail,
                'メールアドレスが変わりました',
                'patch noteのメールアドレスが ' . self::mask($newEmail) . " に変わりました。\n"
                . "心当たりがなければ、運営に知らせてください。\n",
            );
        } catch (\Throwable $e) {
            // 変更はもう済んでいる。知らせが送れなかったことは記録だけにする
            error_log('email change notice failed: ' . $e->getMessage());
        }
        return $this->users->findById($userId) ?? throw HttpException::notFound();
    }

    /**
     * POST /me/password：パスワードを変える（まだ決めていない人は決める）。
     * ほかのセッションとMCPのトークンを切り、今のセッションは続ける
     * @param array<string, mixed> $user @return array<string, mixed> 新しいユーザー
     */
    public function changePassword(array $user, ?string $currentPassword, string $password): array
    {
        $problem = $this->passwords->problem($password);
        if ($problem !== null) {
            throw HttpException::validation(['password' => $problem]);
        }
        $this->confirmIdentity($user, $currentPassword);
        $userId = (int)$user['id'];
        $this->users->resetAccess($userId, password_hash($password, PASSWORD_DEFAULT), $this->clock->now()->format(self::DB_TIME));
        $this->auth->keepSessionAfterReset($userId);
        return $this->users->findById($userId) ?? throw HttpException::notFound();
    }

    /**
     * POST /me/avatar：画面が正方形のJPEGに縮めて送る。サーバーでも読み直し、真ん中を正方形に切って保存する
     * @param array<string, mixed> $user @param array<string, mixed>|null $file $_FILES['image'] @return array{avatar_url: ?string}
     */
    public function uploadAvatar(array $user, ?array $file): array
    {
        $max = $this->config->int('limits.avatar_upload_max_bytes');
        $tooBig = 'JPEGかPNGの画像を選んでください。大きさは' . intdiv($max, 1024 * 1024) . 'MBまでです';
        if ($file === null || ($file['error'] ?? 1) !== UPLOAD_ERR_OK || (int)$file['size'] > $max || !is_file((string)$file['tmp_name'])) {
            throw HttpException::validation(['image' => $tooBig]);
        }
        $this->limiter->consume('avatar:user:' . $user['id'], $this->config->int('limits.avatar_per_hour'), 3600);
        $bytes = (string)file_get_contents((string)$file['tmp_name']);
        $info = @getimagesizefromstring($bytes);
        if ($info === false || !in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG], true)) {
            throw HttpException::validation(['image' => $tooBig]);
        }
        $userId = (int)$user['id'];
        if (!$this->saveSquare($userId, $bytes, (int)$info[0], (int)$info[1])) {
            throw HttpException::validation(['image' => 'この画像は読み込めませんでした。縦横が大きすぎないか確かめてください']);
        }
        $this->users->setAvatar($userId, self::avatarPath($userId), $this->clock->now()->format(self::DB_TIME));
        return ['avatar_url' => self::avatarUrl($this->users->findById($userId) ?? [])];
    }

    /** DELETE /me/avatar @param array<string, mixed> $user */
    public function removeAvatar(array $user): void
    {
        $userId = (int)$user['id'];
        @unlink($this->uploadDir . '/' . self::avatarPath($userId));
        $this->users->setAvatar($userId, null, $this->clock->now()->format(self::DB_TIME));
    }

    /** GET /files/avatars/{userId}.jpg のファイル。退会した人と画像のない人は404 */
    public function avatarFile(int $userId): string
    {
        $u = $this->users->findById($userId) ?? throw HttpException::notFound();
        $file = $this->uploadDir . '/' . (string)($u['avatar_path'] ?? '');
        if ($u['avatar_path'] === null || !is_file($file)) {
            throw HttpException::notFound();
        }
        return $file;
    }

    /** ユーザーを返すところで使う画像のURL。変えたら別のURLになるよう?v=を付ける @param array<string, mixed> $u */
    public static function avatarUrl(array $u): ?string
    {
        if (($u['avatar_path'] ?? null) === null || !isset($u['id'])) {
            return null;
        }
        $v = strtotime((string)$u['avatar_updated_at'] . ' UTC') ?: 0;
        return '/api/files/avatars/' . $u['id'] . '.jpg?v=' . $v;
    }

    /**
     * 本人の確かめ直し。パスワードのある人は今のパスワードで、ない人はログインしてからの時間で確かめる。
     * 今のパスワードの間違いは、ログインの失敗と同じ回数に数える（docs/08_business_rules.mdの5章）
     * @param array<string, mixed> $user
     */
    private function confirmIdentity(array $user, ?string $currentPassword): void
    {
        if ((int)$user['password_set'] !== 1) {
            if (!$this->auth->loggedInWithin($this->config->int('limits.reauth_window_sec'))) {
                throw new HttpException(403, 'reauth_required', '確かめるため、もう一度ログインしてください');
            }
            return;
        }
        $bucket = 'login:' . hash('sha256', strtolower((string)$user['email']));
        $this->limiter->consume($bucket, $this->config->int('limits.login_max'), $this->config->int('limits.login_window_sec'));
        if ($currentPassword === null || $currentPassword === '' || !password_verify($currentPassword, (string)$user['password_hash'])) {
            throw HttpException::validation(['current_password' => '今のパスワードが違います']);
        }
        $this->limiter->reset($bucket);
    }

    /** 真ん中を正方形に切り、avatar_size（256）のJPEGで保存する。メタデータは残らない */
    private function saveSquare(int $userId, string $bytes, int $w, int $h): bool
    {
        if ($w * $h > $this->config->int('limits.screenshot_max_pixels')) {
            return false;
        }
        $src = @imagecreatefromstring($bytes);
        if ($src === false) {
            return false;
        }
        $side = min($w, $h);
        $size = $this->config->int('limits.avatar_size');
        $dst = imagecreatetruecolor($size, $size);
        // 透明な部分は白にする（JPEGは透明を持てない）
        imagefill($dst, 0, 0, (int)imagecolorallocate($dst, 255, 255, 255));
        imagecopyresampled($dst, $src, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), $size, $size, $side, $side);
        imagedestroy($src);
        $dir = $this->uploadDir . '/avatars';
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }
        $tmp = $dir . '/' . $userId . '.tmp';
        $ok = imagejpeg($dst, $tmp, 85);
        imagedestroy($dst);
        return $ok && rename($tmp, $this->uploadDir . '/' . self::avatarPath($userId));
    }

    private static function avatarPath(int $userId): string
    {
        return 'avatars/' . $userId . '.jpg';
    }

    /** 前のアドレスへの知らせに書く新しいアドレス。名前の部分を伏せる（hanako@example.ac.jp → ha***@example.ac.jp） */
    private static function mask(string $email): string
    {
        [$local, $domain] = explode('@', $email, 2) + [1 => ''];
        return mb_substr($local, 0, 2) . '***@' . $domain;
    }
}
