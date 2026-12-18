<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\AffiliationRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UserRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * 学内の確認とOB・OGの申請（docs/04_api.mdの「学内の確認とOB・OGの申請」、S-04、S-12、S-12c、S-18）。
 * 学内は大学のアドレスに届いたリンクを開いて確かめる。OB・OGは名前と卒業年度を送り、運営が承認する
 */
final class AffiliationService
{
    private const DB_TIME = 'Y-m-d H:i:s.v';
    private const PAGE = 50;
    /** 卒業年度の下限（大学ができた年より前はない。細かい年は運営が審査で確かめる） */
    private const OLDEST_YEAR = 1950;

    public function __construct(
        private AffiliationRepository $repo,
        private UserRepository $users,
        private NotificationService $notifications,
        private SettingsRepository $settings,
        private RateLimiter $limiter,
        private Mailer $mailer,
        private Config $config,
        private Clock $clock,
    ) {
    }

    public function isCampusEmail(string $email): bool
    {
        $domain = substr((string)strrchr(strtolower(trim($email)), '@'), 1);
        return in_array($domain, array_map('strtolower', (array)$this->config->get('campus_email_domains', [])), true);
    }

    /**
     * 名前と卒業年度を確かめる。登録の画面ではほかの欄と一緒にエラーを出すので、ここでは投げずに返す
     * @param array<string, mixed> $b @return array{0: array{name: string, year: int}|null, 1: array<string, string>}
     */
    public function checkAlumni(array $b): array
    {
        $errors = [];
        $name = is_string($b['alumni_name'] ?? $b['name'] ?? null) ? trim((string)($b['alumni_name'] ?? $b['name'])) : '';
        if ($name === '' || mb_strlen($name) > 50) {
            $errors['alumni_name'] = '名前は1〜50字で書いてください';
        }
        $raw = $b['graduation_year'] ?? null;
        $year = is_bool($raw) ? false : filter_var($raw, FILTER_VALIDATE_INT);
        $thisYear = (int)$this->clock->now()->format('Y');
        if ($year === false || $year < self::OLDEST_YEAR || $year > $thisYear) {
            $errors['graduation_year'] = "卒業年度は" . self::OLDEST_YEAR . "〜{$thisYear}で選んでください";
        }
        return [$errors === [] ? ['name' => $name, 'year' => (int)$year] : null, $errors];
    }

    /**
     * 大学のアドレスに確認のメールを送る（POST /me/campus-verification）
     * @param array<string, mixed> $user @return array{email: string, expires_at: string}
     */
    public function sendCampusVerification(array $user, string $email): array
    {
        $email = strtolower(trim($email));
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 255 || !$this->isCampusEmail($email)) {
            throw HttpException::validation(['email' => '大学のメールアドレスを入れてください']);
        }
        if ($user['affiliation'] === 'campus') {
            throw new HttpException(409, 'conflict', 'すでに学内として認証されています');
        }
        // 他人のアドレスにメールを送り続けられないよう、1人につき回数を止める
        $this->limiter->consume(
            'campus_verify:' . $user['id'],
            (int)$this->config->get('limits.campus_verify_per_hour', 3),
            3600,
        );
        $token = bin2hex(random_bytes(32));
        $ttl = (int)$this->config->get('limits.campus_verify_ttl_sec', 3600);
        $expires = $this->clock->now()->modify("+{$ttl} seconds");
        $this->repo->createVerification((int)$user['id'], $email, hash('sha256', $token), $expires->format(self::DB_TIME));
        $url = rtrim((string)$this->config->get('app.url', ''), '/') . '/verify/campus?token=' . $token;
        $minutes = intdiv($ttl, 60);
        $this->mailer->send(
            $email,
            '学内のアカウントの確認',
            "{$user['display_name']}さんのアカウントを、学内のアカウントとして確かめます。\n"
            . "次のURLを開き、「学内として確認する」を押してください（{$minutes}分間有効、1回だけ使えます）。\n\n{$url}\n\n"
            . "心当たりがなければ、このメールは捨ててください。\n",
        );
        return ['email' => $email, 'expires_at' => Time::iso($expires->format(self::DB_TIME)) ?? ''];
    }

    /**
     * トークンで学内にする（POST /campus-verification/confirm）。
     * 大学のメールはログインしていないブラウザで開くことが多いので、トークンだけで、確認のメールを送ったアカウントを確かめる。
     * ログインしていれば、ほかの人のトークンは使えない（別のアカウントを確かめたと取り違えないように）
     * @param array<string, mixed>|null $user @return array<string, mixed> 新しいユーザー
     */
    public function confirmCampus(?array $user, string $token): array
    {
        $bad = new HttpException(400, 'invalid_token', 'このリンクは使えません。マイページからもう一度送ってください');
        if (preg_match('/^[0-9a-f]{64}$/', $token) !== 1) {
            throw $bad;
        }
        $now = $this->now();
        $userId = $this->repo->transaction(function () use ($token, $user, $now, $bad): int {
            $row = $this->repo->lockUsableVerification(hash('sha256', $token), $now) ?? throw $bad;
            $userId = (int)$row['user_id'];
            if ($user !== null && (int)$user['id'] !== $userId) {
                throw $bad;
            }
            $this->repo->setAffiliation($userId, 'campus');
            // 登録したアドレスに届いたリンクなら、メールアドレスも本人のもの
            if (strtolower((string)$row['email']) === strtolower((string)($this->users->findById($userId)['email'] ?? ''))) {
                $this->users->markEmailVerified($userId, $now);
            }
            $this->repo->closeVerificationsFor($userId, $now);
            return $userId;
        });
        return $this->users->findById($userId) ?? throw HttpException::unauthenticated();
    }

    /**
     * OB・OGとして申請する（POST /me/alumni-application）
     * @param array<string, mixed> $user @param array{name: string, year: int} $alumni @return array<string, mixed>
     */
    public function applyAlumni(array $user, array $alumni): array
    {
        if ($user['affiliation'] !== 'pending') {
            throw new HttpException(409, 'conflict', 'すでに学内かOB・OGとして認証されています');
        }
        $userId = (int)$user['id'];
        $latest = $this->repo->latestApplicationOf($userId);
        if ($latest !== null && $latest['status'] === 'pending') {
            throw new HttpException(409, 'conflict', '申請はもう届いています。運営が確かめるまでお待ちください');
        }
        $this->repo->createApplication($userId, $alumni['name'], $alumni['year']);
        $this->notifications->notify($this->repo->adminIds(), 'admin.alumni_application', []);
        return self::presentOwn($this->repo->latestApplicationOf($userId) ?? []);
    }

    /** @param array<string, mixed> $user @return array<string, mixed>|null */
    public function myApplication(array $user): ?array
    {
        $row = $this->repo->latestApplicationOf((int)$user['id']);
        return $row === null ? null : self::presentOwn($row);
    }

    /** 届いたレビューが設定の数以上なら、アイコンを青く光らせる */
    public function isPopular(int $userId): bool
    {
        return $this->repo->receivedReviewCount($userId) >= $this->popularThreshold();
    }

    public function popularThreshold(): int
    {
        return max(1, (int)$this->settings->get('badge.popular_reviews', 10));
    }

    /** @param array<string, mixed> $q @return array{data: list<array<string, mixed>>, meta: array<string, int>} */
    public function applications(array $q): array
    {
        $status = in_array($q['status'] ?? null, ['pending', 'approved', 'rejected'], true) ? (string)$q['status'] : null;
        $page = max(1, (int)($q['page'] ?? 1));
        $rows = $this->repo->applications($status, self::PAGE, ($page - 1) * self::PAGE);
        return [
            'data' => array_map(static fn (array $a) => self::presentOwn($a) + [
                'user' => ['id' => (string)$a['user_id'], 'display_name' => $a['display_name'], 'email' => $a['email']],
            ], $rows),
            'meta' => ['total' => $this->repo->applicationCount($status), 'page' => $page, 'per_page' => self::PAGE],
        ];
    }

    /** @param array<string, mixed> $admin @return array<string, mixed> */
    public function approve(int $id, array $admin): array
    {
        return $this->decide($id, $admin, 'approved', null);
    }

    /** @param array<string, mixed> $admin @return array<string, mixed> */
    public function reject(int $id, array $admin, mixed $reason): array
    {
        $reason = is_string($reason) ? trim($reason) : '';
        if ($reason === '' || mb_strlen($reason) > 300) {
            throw HttpException::validation(['reason' => '断る理由を1〜300字で書いてください']);
        }
        return $this->decide($id, $admin, 'rejected', $reason);
    }

    /** @param array<string, mixed> $admin @return array<string, mixed> */
    private function decide(int $id, array $admin, string $status, ?string $reason): array
    {
        $now = $this->now();
        $adminId = (int)$admin['id'];
        $row = $this->repo->transaction(function () use ($id, $status, $reason, $adminId, $now): array {
            $row = $this->repo->lockApplication($id) ?? throw HttpException::notFound();
            if ($row['status'] !== 'pending') {
                throw new HttpException(409, 'conflict', 'この申請はもう審査しました');
            }
            $this->repo->decideApplication($id, $status, $reason, $adminId, $now);
            $userId = (int)$row['user_id'];
            if ($status === 'approved') {
                $this->users->lock($userId);
                // 先に学内として確かめた人は、学内のままにする
                if (($this->users->findById($userId)['affiliation'] ?? '') === 'pending') {
                    $this->repo->setAffiliation($userId, 'alumni');
                }
            }
            $this->repo->audit($adminId, 'alumni_application.' . $status, $userId, ['application_id' => $id]);
            return $this->repo->lockApplication($id) ?? $row;
        });
        $this->notifications->notify(
            [(int)$row['user_id']],
            $status === 'approved' ? 'alumni.approved' : 'alumni.rejected',
            $reason === null ? [] : ['reason' => $reason],
        );
        return self::presentOwn($row);
    }

    /** @param array<string, mixed> $a @return array<string, mixed> */
    private static function presentOwn(array $a): array
    {
        return [
            'id' => (string)$a['id'],
            'name' => $a['name'],
            'graduation_year' => (int)$a['graduation_year'],
            'status' => $a['status'],
            'reject_reason' => $a['reject_reason'],
            'created_at' => Time::iso($a['created_at']),
            'reviewed_at' => Time::iso($a['reviewed_at']),
        ];
    }

    private function now(): string
    {
        return $this->clock->now()->format(self::DB_TIME);
    }
}
