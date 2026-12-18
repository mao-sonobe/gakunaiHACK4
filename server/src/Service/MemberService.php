<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\InviteRepository;
use Fbp\Repository\ProjectRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * チームへの招待、招待を受ける、メンバーを外す、自分で抜ける（docs/04_api.mdの「チームの招待」、決まりはdocs/08_business_rules.mdの3.1）。
 * トークンは32バイトの乱数で、DBにはSHA-256だけを入れる。期限は7日（docs/09_security_privacy.mdの2章）
 */
final class MemberService
{
    private const DB_TIME = 'Y-m-d H:i:s.v';
    private const API_TIME = 'Y-m-d\TH:i:s.v\Z';

    public function __construct(
        private ProjectRepository $projects,
        private InviteRepository $invites,
        private Mailer $mailer,
        private Config $config,
        private Clock $clock,
        private RateLimiter $limiter,
        private UnlockService $unlock,
    ) {
    }

    /** @param array<string, mixed> $user @param array<string, mixed> $b @return array<string, mixed> */
    public function invite(string $slug, array $user, array $b): array
    {
        $p = $this->ownedProject($slug, $user);
        $email = strtolower(trim((string)($b['email'] ?? '')));
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false || strlen($email) > 255) {
            throw HttpException::validation(['email' => 'メールアドレスを入力してください']);
        }
        if ($this->invites->isMemberEmail((int)$p['id'], $email)) {
            throw new HttpException(409, 'conflict', 'この人はすでにメンバーです');
        }
        // 学外を含むどのアドレスにも送れるので、1人1日の回数を止める（docs/08_business_rules.mdの5章）
        $this->limiter->consume('invite:user:' . $user['id'], $this->config->int('limits.invites_per_day'), 86400);
        $token = bin2hex(random_bytes(32));
        $days = $this->config->int('limits.invite_valid_days');
        $now = $this->clock->now();
        $expires = $now->modify('+' . $days . ' days');
        $max = $this->config->int('limits.max_members');
        $id = $this->invites->createWithinLimit(
            (int)$p['id'], $email, hash('sha256', $token), (int)$user['id'], $expires->format(self::DB_TIME), $now->format(self::DB_TIME), $max,
        ) ?? throw new HttpException(409, 'conflict', "チームは{$max}人までです");

        $url = rtrim((string)$this->config->get('app.url', ''), '/') . '/invites/' . $token;
        $this->mailer->send(
            $email,
            '「' . $p['title'] . '」のチームに招待されました',
            $user['display_name'] . "さんから、作品「{$p['title']}」のチームに招待されました。\n"
            . "次のURLを開いて、ログインしてから招待を受けてください（{$days}日間有効）。\n\n{$url}\n",
        );
        return ['id' => (string)$id, 'email' => $email, 'expires_at' => $expires->format(self::API_TIME)];
    }

    /** 招待中の一覧（owner） @param array<string, mixed> $user @return list<array<string, mixed>> */
    public function pending(string $slug, array $user): array
    {
        $p = $this->ownedProject($slug, $user);
        return array_map(fn (array $i): array => [
            'id' => (string)$i['id'],
            'email' => (string)$i['email'],
            'invited_by' => $i['invited_by_name'] === null ? null : ['id' => (string)$i['invited_by'], 'display_name' => (string)$i['invited_by_name']],
            'expires_at' => self::apiTime((string)$i['expires_at']),
        ], $this->invites->pending((int)$p['id'], $this->clock->now()->format(self::DB_TIME)));
    }

    /** 1作品のメンバーの上限。招待中も数える（docs/08_business_rules.mdの3.1） */
    public function maxMembers(): int
    {
        return $this->config->int('limits.max_members');
    }

    /** 招待の取り消し（owner） @param array<string, mixed> $user */
    public function cancel(string $slug, array $user, int $inviteId): void
    {
        $p = $this->ownedProject($slug, $user);
        if (!$this->invites->deletePending((int)$p['id'], $inviteId)) {
            throw HttpException::notFound();
        }
    }

    /**
     * S-20に出す招待の中身。ログインしていなくても読める。招待先のメールアドレスは返さない
     * @param array<string, mixed>|null $user @return array<string, mixed>
     */
    public function preview(string $token, ?array $user): array
    {
        if (preg_match('/^[0-9a-f]{64}$/', $token) !== 1) {
            throw HttpException::notFound();
        }
        $i = $this->invites->findWithProject(hash('sha256', $token)) ?? throw HttpException::notFound();
        $status = $i['accepted_at'] !== null ? 'accepted'
            : ((string)$i['expires_at'] <= $this->clock->now()->format(self::DB_TIME) ? 'expired' : 'usable');
        $usable = $status === 'usable';
        return [
            'status' => $status,
            'project' => $usable ? ['slug' => (string)$i['slug'], 'title' => (string)$i['title']] : null,
            'invited_by' => $usable && $i['invited_by_name'] !== null ? ['display_name' => (string)$i['invited_by_name']] : null,
            'expires_at' => self::apiTime((string)$i['expires_at']),
            'matches_you' => $user === null ? null : strtolower((string)$user['email']) === strtolower((string)$i['email']),
        ];
    }

    /** @param array<string, mixed> $user @return array{slug: string} */
    public function accept(string $token, array $user): array
    {
        if (preg_match('/^[0-9a-f]{64}$/', $token) !== 1) {
            throw HttpException::notFound();
        }
        $now = $this->clock->now()->format(self::DB_TIME);
        $invite = $this->invites->findUsable(hash('sha256', $token), $now) ?? throw HttpException::notFound();
        // メンバーは届いたレビューを読めるので、URLを見ただけの別の人には受けさせない
        if (strtolower((string)$invite['email']) !== strtolower((string)$user['email'])) {
            throw HttpException::notFound();
        }
        if (!$this->invites->accept((int)$invite['id'], (int)$invite['project_id'], (int)$user['id'], $now)) {
            throw HttpException::notFound();
        }
        $p = $this->projects->findById((int)$invite['project_id']) ?? throw HttpException::notFound();
        return ['slug' => (string)$p['slug']];
    }

    /** @param array<string, mixed> $user */
    public function remove(string $slug, array $user, int $userId): void
    {
        $p = $this->ownedProject($slug, $user);
        if ($this->projects->memberRole((int)$p['id'], $userId) === null) {
            throw HttpException::notFound();
        }
        // 外す人が書いたレビューで読めていたものは、外したあとも読めたままにする（docs/08_business_rules.mdの1.6）
        $this->unlock->keepReadable((int)$p['id']);
        if (!$this->invites->removeMember((int)$p['id'], $userId)) {
            throw new HttpException(409, 'conflict', '最後のownerは外せません');
        }
    }

    /** 自分でチームから抜ける。最後のownerは抜けられない @param array<string, mixed> $user */
    public function leave(string $slug, array $user): void
    {
        $p = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        if ($this->projects->memberRole((int)$p['id'], (int)$user['id']) === null) {
            throw HttpException::notFound();
        }
        // 抜ける人が書いたレビューで読めていたものは、抜けたあとも読めたままにする（docs/08_business_rules.mdの1.6）
        $this->unlock->keepReadable((int)$p['id']);
        if (!$this->invites->removeMember((int)$p['id'], (int)$user['id'])) {
            throw new HttpException(409, 'conflict', '最後のownerは抜けられません');
        }
    }

    private static function apiTime(string $db): string
    {
        return (new \DateTimeImmutable($db, new \DateTimeZone('UTC')))->format(self::API_TIME);
    }

    /** @param array<string, mixed> $user @return array<string, mixed> */
    private function ownedProject(string $slug, array $user): array
    {
        $p = $this->projects->findBySlug($slug) ?? throw HttpException::notFound();
        $role = $this->projects->memberRole((int)$p['id'], (int)$user['id']);
        if ($role === null && $p['visibility'] !== 'public') {
            throw HttpException::notFound();
        }
        if ($role !== 'owner') {
            throw HttpException::forbidden();
        }
        return $p;
    }
}
