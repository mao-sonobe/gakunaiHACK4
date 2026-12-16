<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Http\HttpException;
use Fbp\Mail\Mailer;
use Fbp\Repository\NotificationRepository;
use Fbp\Support\Clock;
use Fbp\Support\Config;

/**
 * 通知（docs/08_business_rules.md の4章）。プラットフォームの中に出し、決まった種類だけメールでも知らせる。
 * メールは同じ人・同じ種類で1時間に1通にまとめる
 */
final class NotificationService
{
    /** メールでも知らせる種類（4章の表の「メール：する」） */
    public const EMAIL_TYPES = ['review.received', 'update_log.published', 'project.invited', 'project.reminder', 'admin.report'];

    public function __construct(
        private NotificationRepository $repo,
        private Mailer $mailer,
        private Config $config,
        private Clock $clock,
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
        $limit = max(1, min(50, (int)($query['limit'] ?? 20)));
        $cursor = isset($query['cursor']) && ctype_digit($query['cursor']) ? (int)$query['cursor'] : null;
        $rows = $this->repo->listFor((int)$user['id'], $limit, $cursor);
        $data = array_map(fn ($n) => $this->present($n), $rows);
        $next = count($rows) === $limit ? (string)end($rows)['id'] : null;
        return ['data' => $data, 'meta' => ['unread_count' => $this->repo->unreadCount((int)$user['id']), 'next_cursor' => $next]];
    }

    /** POST /notifications/read。ids がなければ全部 @param array<string, mixed> $user @param array<string, mixed> $b */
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

    /** メール通知を受け取るか（PATCH /me の notify_email） @param array<string, mixed> $user */
    public function setEmail(array $user, bool $on): void
    {
        $this->repo->setNotifyEmail((int)$user['id'], $on);
    }

    /**
     * まだメールで知らせていない通知を、人ごと・種類ごとに1通にまとめて送る（scheduler から呼ぶ）
     * @return int 送ったメールの数
     */
    public function sendPendingEmails(): int
    {
        $gap = (int)$this->config->get('notifications.email_min_interval_sec', 3600);
        $groups = [];
        foreach ($this->repo->pendingEmails(self::EMAIL_TYPES) as $n) {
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
            $this->mailer->send((string)$first['email'], $subject, $body);
            $this->repo->markEmailed(array_map(static fn ($r) => (int)$r['id'], $rows), $this->now());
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
        return ['【学内フィードバック】' . $subject, $body];
    }

    private function now(): string
    {
        return $this->clock->now()->format('Y-m-d H:i:s.v');
    }
}
