<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\NotificationRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;
use Fbp\Support\Logger;

/**
 * 通知（docs/08_business_rules.mdの4章）。プラットフォームの中に出し、決まった種類だけメールでも知らせる。
 * メールは同じ人・同じ種類で1時間に1通にまとめる
 */
final class NotificationService
{
    private const DB_TIME = 'Y-m-d H:i:s.v';

    /** メールでも知らせる種類（4章の表の「メール：する」） */
    public const EMAIL_TYPES = ['review.received', 'update_log.published', 'project.invited', 'project.reminder', 'admin.report'];

    public function __construct(
        private NotificationRepository $repo,
        private Mailer $mailer,
        private Config $config,
        private Clock $clock,
        private ?Logger $logger = null,
    ) {
    }

    /** @param list<int> $userIds @param array<string, mixed> $payload */
    public function notify(array $userIds, string $type, array $payload): void
    {
        foreach (array_unique($userIds) as $uid) {
            $this->repo->create((int)$uid, $type, $payload);
        }
    }

    /** GET /notifications @param array<string, mixed> $user @param array<string, string> $query @return array{data: list<array<string, mixed>>, meta: array<string, mixed>} */
    public function list(array $user, array $query): array
    {
        $limit = max(1, min($this->config->int('limits.list_page_max'), (int)($query['limit'] ?? $this->config->int('limits.list_page_size'))));
        $cursor = isset($query['cursor']) && ctype_digit($query['cursor']) ? (int)$query['cursor'] : null;
        $rows = $this->repo->listFor((int)$user['id'], $limit, $cursor);
        $data = array_map(fn ($n) => $this->present($n), $rows);
        $next = count($rows) === $limit ? (string)end($rows)['id'] : null;
        return ['data' => $data, 'meta' => ['unread_count' => $this->repo->unreadCount((int)$user['id']), 'next_cursor' => $next]];
    }

    /** POST /notifications/read。idsがなければ全部 @param array<string, mixed> $user @param array<string, mixed> $b */
    public function markRead(array $user, array $b): int
    {
        $ids = null;
        if (array_key_exists('ids', $b)) {
            if (!is_array($b['ids'])) {
                throw HttpException::validation(['ids' => 'IDの一覧で送ってください']);
            }
            $ids = array_values(array_map('intval', array_filter($b['ids'], 'is_numeric')));
        }
        $this->repo->markRead((int)$user['id'], $ids, $this->now());
        return $this->repo->unreadCount((int)$user['id']);
    }

    /** メール通知を受け取るか（PATCH /meのnotify_email） @param array<string, mixed> $user */
    public function setEmail(array $user, bool $on): void
    {
        $this->repo->setNotifyEmail((int)$user['id'], $on);
    }

    /**
     * まだメールで知らせていない通知を、人ごと・種類ごとに1通にまとめて送る（schedulerから呼ぶ）
     * @return int送ったメールの数
     */
    public function sendPendingEmails(): int
    {
        $gap = $this->config->int('notifications.email_min_interval_sec');
        $groups = [];
        $now = $this->clock->now();
        $since = $now->modify('-' . $this->config->int('notifications.email_max_age_days') . ' days')->format(self::DB_TIME);
        $retryBefore = $now->modify('-' . $this->config->int('notifications.email_retry_sec') . ' seconds')->format(self::DB_TIME);
        foreach ($this->repo->pendingEmails(self::EMAIL_TYPES, $since, $retryBefore) as $n) {
            $groups[$n['user_id'] . '|' . $n['type']][] = $n;
        }
        $sent = 0;
        foreach ($groups as $rows) {
            $first = $rows[0];
            $last = $this->repo->lastEmailedAt((int)$first['user_id'], (string)$first['type']);
            if ($last !== null && strtotime($last . ' UTC') > $this->clock->now()->getTimestamp() - $gap) {
                continue; // 1時間以内に同じ種類を送っている。次の回にまとめる
            }
            [$subject, $body] = $this->mail($rows);
            $ids = array_map(static fn ($r) => (int)$r['id'], $rows);
            try {
                $this->mailer->send((string)$first['email'], $subject, $body);
            } catch (\Throwable $e) {
                // 1人に送れなくても、ほかの人の分は続ける。送れなかった分は、時間をおいてもう一度試す
                $this->repo->markEmailFailed($ids, $this->now());
                $this->logger?->error('notification_email_failed', [
                    'user_id' => (int)$first['user_id'],
                    'type' => $first['type'],
                    // メールアドレスはログに残さない
                    'message' => preg_replace('/\S+@\S+/u', '（メール）', $e->getMessage()),
                ]);
                continue;
            }
            $this->repo->markEmailed($ids, $this->now());
            $sent++;
        }
        return $sent;
    }

    /** @param array<string, mixed> $n @return array<string, mixed> */
    public function present(array $n): array
    {
        $p = json_decode((string)$n['payload'], true) ?: [];
        [$text, $link] = self::message((string)$n['type'], $p);
        return [
            'id' => (string)$n['id'],
            'type' => $n['type'],
            'text' => $text,
            'link' => $link,
            'read' => $n['read_at'] !== null,
            'read_at' => Time::iso($n['read_at']),
            'payload' => array_intersect_key($p, array_flip(['project_slug', 'project_title', 'days', 'count'])),
            'created_at' => Time::iso($n['created_at']),
        ];
    }

    /** @param array<string, mixed> $p @return array{0: string, 1: string} */
    private static function message(string $type, array $p): array
    {
        $title = (string)($p['project_title'] ?? '');
        $slug = rawurlencode((string)($p['project_slug'] ?? ''));
        return match ($type) {
            'review.received' => ["「{$title}」にレビューが届きました", "/projects/{$slug}/dashboard?tab=reviews"],
            'review.unlocked' => ["「{$title}」に届いたレビューが" . (int)($p['count'] ?? 1) . '件読めるようになりました', "/projects/{$slug}/dashboard?tab=reviews"],
            'review.helpful' => ["「{$title}」へのあなたのレビューに「役に立った」が付きました", "/projects/{$slug}"],
            'update_log.published' => ["「{$title}」が、あなたのレビューをもとに更新されました", "/projects/{$slug}"],
            'project.invited' => ["「{$title}」のチームに招待されました", (string)($p['accept_path'] ?? "/projects/{$slug}")],
            'project.reminder' => ["「{$title}」の最後の更新から" . (int)($p['days'] ?? 30) . '日たちました。届いたレビューを見直してみませんか', "/projects/{$slug}/dashboard"],
            'admin.report' => ['レビューが通報されました', '/admin/reports'],
            'alumni.approved' => ['OB・OGとして承認されました', '/mypage'],
            'alumni.rejected' => ['OB・OGの申請が通りませんでした（' . (string)($p['reason'] ?? '') . '）', '/mypage'],
            'admin.alumni_application' => ['OB・OGの申請が届きました', '/admin/alumni'],
            default => ['お知らせがあります', '/notifications'],
        };
    }

    /** @param list<array<string, mixed>> $rows @return array{0: string, 1: string} */
    private function mail(array $rows): array
    {
        $base = rtrim((string)$this->config->get('app.url', ''), '/');
        $lines = array_map(function ($n) use ($base) {
            $m = $this->present($n);
            return "・{$m['text']}\n  {$base}{$m['link']}";
        }, $rows);
        $first = $this->present($rows[0])['text'];
        $subject = count($rows) === 1 ? $first : $first . ' ほか' . (count($rows) - 1) . '件';
        $body = $rows[0]['display_name'] . "さん\n\n" . implode("\n", $lines)
            . "\n\nメールでのお知らせは、マイページの設定で止められます。\n";
        return ['【patch note】' . $subject, $body];
    }

    /** まだ見ていない「レビューが届いた」の数（作品のslug => 件数） @param array<string, mixed> $user @return array<string, int> */
    public function unreadReviewsByProject(array $user): array
    {
        $out = [];
        foreach ($this->repo->unreadPayloads((int)$user['id'], 'review.received') as $json) {
            $slug = (string)((json_decode($json, true) ?: [])['project_slug'] ?? '');
            $out[$slug] = ($out[$slug] ?? 0) + 1;
        }
        return $out;
    }

    private function now(): string
    {
        return $this->clock->now()->format(self::DB_TIME);
    }
}
