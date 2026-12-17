<?php

declare(strict_types=1);

namespace Fbp\Service\Reminder;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\Repository\ReminderRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\NotificationService;
use Fbp\Support\Clock;

/**
 * 1日1回の定期処理：しばらく更新がない作品のメンバーに project.reminder を送る（docs/08_business_rules.md の4.1）。
 * 送るかどうかは ReminderPolicy が決める。ここは対象を集めて通知を作るだけ
 */
final class ReminderJob
{
    public function __construct(
        private ReminderRepository $repo,
        private NotificationService $notifications,
        private SettingsRepository $settings,
        private Clock $clock,
    ) {
    }

    /** @return int 通知を送った作品の数 */
    public function run(): int
    {
        $policy = ReminderPolicy::fromSettings(fn (string $key, mixed $default): mixed => $this->settings->get($key, $default));
        $now = $this->clock->now();
        $reminded = $this->repo->lastRemindedAt();
        $sent = 0;
        foreach ($this->repo->projects() as $p) {
            $last = ReminderPolicy::lastActivity(self::utc($p['started_at']), self::utcOrNull($p['last_commit_at']), self::utcOrNull($p['last_update_log_at']));
            $days = $policy->decide($last, isset($reminded[$p['id']]) ? self::utc($reminded[$p['id']]) : null, $now);
            if ($days === null) {
                continue;
            }
            $members = $this->repo->memberIds($p['id']);
            if ($members === []) {
                continue;
            }
            $this->notifications->notify($members, 'project.reminder', [
                'project_id' => (string)$p['id'],
                'project_slug' => $p['slug'],
                'project_title' => $p['title'],
                'days' => $days,
            ]);
            $sent++;
        }
        return $sent;
    }

    private static function utc(string $dbTime): DateTimeImmutable
    {
        return new DateTimeImmutable($dbTime, new DateTimeZone('UTC'));
    }

    private static function utcOrNull(?string $dbTime): ?DateTimeImmutable
    {
        return $dbTime === null || $dbTime === '' ? null : self::utc($dbTime);
    }
}
