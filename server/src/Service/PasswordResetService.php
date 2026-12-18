<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\PasswordResetRepository;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * パスワードの再設定（POST /auth/password/forgot、POST /auth/password/reset。docs/04_api.md、S-05）。
 * 登録があるかどうかを外に知らせない。トークンは32バイトの乱数で、DBにはSHA-256だけを保存する（docs/09_security_privacy.mdの2章）
 */
final class PasswordResetService
{
    private const DB_TIME = 'Y-m-d H:i:s.v';

    public function __construct(
        private UserRepository $users,
        private PasswordResetRepository $resets,
        private PasswordPolicy $passwords,
        private RateLimiter $limiter,
        private Mailer $mailer,
        private Config $config,
        private Clock $clock,
    ) {
    }

    /** 再設定のメールを送る。登録がなくても、何も言わずに同じように終える */
    public function forgot(string $email): void
    {
        $email = strtolower(trim($email));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 255) {
            throw HttpException::validation(['email' => 'メールアドレスの形を確認してください']);
        }
        // 他人のアドレスにメールを送り続けられないよう、1つのアドレスにつき回数を止める。登録の有無に関係なく数える
        $this->limiter->consume(
            'password_reset:' . hash('sha256', $email),
            $this->config->int('limits.password_reset_max'),
            $this->config->int('limits.password_reset_window_sec'),
        );
        $user = $this->users->findByEmail($email);
        if ($user === null) {
            return;
        }
        $token = bin2hex(random_bytes(32));
        $minutes = $this->config->int('limits.password_reset_valid_min');
        $expires = $this->clock->now()->modify("+{$minutes} minutes");
        $this->resets->create((int)$user['id'], hash('sha256', $token), $expires->format(self::DB_TIME));

        $url = rtrim((string)$this->config->get('app.url', ''), '/') . '/password/reset?token=' . $token;
        try {
            $this->mailer->send(
                $email,
                'パスワードの再設定',
                "パスワードの再設定を受け付けました。\n"
                . "次のURLを開いて、新しいパスワードを決めてください（{$minutes}分間有効、1回だけ使えます）。\n\n{$url}\n\n"
                . "心当たりがなければ、このメールは捨ててください。パスワードは変わりません。\n",
            );
        } catch (\Throwable $e) {
            // 送れなかったことを返すと、登録があると分かってしまう。記録だけ残して同じ返事にする
            error_log('password reset mail failed: ' . $e->getMessage());
        }
    }

    /** トークンを確かめてパスワードを決め直す。ほかのログイン中のセッションとMCPのトークンも切る */
    public function reset(string $token, string $password): void
    {
        $errors = [];
        $badToken = 'リンクが正しくないか、期限が切れています。もう一度メールを送ってください';
        if (preg_match('/^[0-9a-f]{64}$/', $token) !== 1) {
            $errors['token'] = $badToken;
        }
        $problem = $this->passwords->problem($password);
        if ($problem !== null) {
            $errors['password'] = $problem;
        }
        if ($errors !== []) {
            throw HttpException::validation($errors);
        }
        $now = $this->clock->now()->format(self::DB_TIME);
        $hash = password_hash($password, PASSWORD_DEFAULT);
        $this->resets->transaction(function () use ($token, $now, $hash, $badToken): void {
            $row = $this->resets->lockUsable(hash('sha256', $token), $now)
                ?? throw HttpException::validation(['token' => $badToken]);
            $userId = (int)$row['user_id'];
            if ($this->users->findById($userId) === null) {
                throw HttpException::validation(['token' => $badToken]);
            }
            $this->users->resetAccess($userId, $hash, $now);
            // メールのリンクを開けたので、メールアドレスは本人のもの
            $this->users->markEmailVerified($userId, $now);
            $this->resets->useAllFor($userId, $now);
        });
    }
}
