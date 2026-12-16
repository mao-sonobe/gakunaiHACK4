<?php

declare(strict_types=1);

// scheduler コンテナが1分ごとに動かす（docs/02_architecture.md の5.3）。時間が来た処理だけを動かす
// 間隔と二重起動の防止は jobs テーブルで見る（JobRunner）
use Fbp\Job\JobRunner;
use Fbp\Mail\MailerFactory;
use Fbp\Repository\JobRepository;
use Fbp\Repository\NotificationRepository;
use Fbp\Service\NotificationService;
use Fbp\Support\Clock;

require __DIR__ . '/bootstrap.php';

$clock = new Clock();
$runner = new JobRunner(new JobRepository($pdo), $clock);
$notifications = new NotificationService(new NotificationRepository($pdo), MailerFactory::make($config, $root, $clock), $config, $clock);

$jobs = [
    // 通知メール：人ごと・種類ごとに1時間に1通まで（docs/08_business_rules.md の4章）
    ['notify_email', (int)$config->get('jobs.notify_email_interval_sec', 300), fn () => 'sent=' . $notifications->sendPendingEmails()],
    // GitHub同期：1日1回
    ['repo_sync', (int)$config->get('jobs.repo_sync_interval_sec', 86400), function () use ($root): string {
        passthru('php ' . escapeshellarg($root . '/bin/sync-repos.php'), $code);
        return 'exit=' . $code;
    }],
];
foreach ($jobs as [$name, $interval, $fn]) {
    try {
        $r = $runner->run($name, $interval, $fn);
        if ($r !== null) {
            fwrite(STDOUT, date('c') . " {$name} {$r}\n");
        }
    } catch (\Throwable $e) {
        fwrite(STDERR, date('c') . " {$name} failed: " . $e->getMessage() . "\n");
    }
}
