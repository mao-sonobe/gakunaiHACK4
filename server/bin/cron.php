<?php

declare(strict_types=1);

// schedulerコンテナが1分ごとに動かす（docs/02_architecture.mdの5.3）。時間が来た処理だけを動かす
// 間隔と二重起動の防止はjobsテーブルで見る（JobRunner）
use Fbp\Job\JobRunner;
use Fbp\Mail\MailerFactory;
use Fbp\Repository\JobRepository;
use Fbp\Repository\NotificationRepository;
use Fbp\Repository\ReminderRepository;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\NotificationService;
use Fbp\Service\Reminder\ReminderJob;
use Fbp\Support\Clock;
use Fbp\Support\Logger;

require __DIR__ . '/bootstrap.php';

$clock = new Clock();
$logger = new Logger($root . '/storage/logs', bin2hex(random_bytes(8)), $clock);
$runner = new JobRunner(new JobRepository($pdo), $clock, $config);
$notifications = new NotificationService(new NotificationRepository($pdo), MailerFactory::make($config, $root, $clock), $config, $clock, $logger);
$reminders = new ReminderJob(new ReminderRepository($pdo), $notifications, new SettingsRepository($pdo), $clock);

$jobs = [
    // 通知メール：人ごと・種類ごとに1時間に1通まで（docs/08_business_rules.mdの4章）
    ['notify_email', $config->int('jobs.notify_email_interval_sec'), fn () => 'sent=' . $notifications->sendPendingEmails()],
    // GitHub同期：1日1回
    ['repo_sync', $config->int('jobs.repo_sync_interval_sec'), function () use ($root): string {
        passthru('php ' . escapeshellarg($root . '/bin/sync-repos.php'), $code);
        return 'exit=' . $code;
    }, $config->int('jobs.repo_sync_stale_sec')],
    // 止まりそうな作品への通知：1日1回（docs/08_business_rules.mdの4.1）
    ['project_reminder', $config->int('jobs.project_reminder_interval_sec'), fn () => 'projects=' . $reminders->run()],
];
foreach ($jobs as $job) {
    [$name, $interval, $fn] = $job;
    try {
        $r = $runner->run($name, $interval, $fn, $job[3] ?? null);
        if ($r !== null) {
            fwrite(STDOUT, date('c') . " {$name} {$r}\n");
        }
    } catch (\Throwable $e) {
        fwrite(STDERR, date('c') . " {$name} failed: " . $e->getMessage() . "\n");
    }
}
