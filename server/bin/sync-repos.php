<?php

declare(strict_types=1);

// 1日1回のGitHub同期（docs/02_architecture.mdの定期処理）。schedulerからphp bin/sync-repos.phpで呼ぶ

use Fbp\GitHub\HttpGitHubClient;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\RepoSnapshotRepository;
use Fbp\Service\RateLimiter;
use Fbp\Service\RepoSyncService;
use Fbp\Support\Clock;

require __DIR__ . '/bootstrap.php';

$clock = new Clock();
$service = new RepoSyncService(
    new ProjectRepository($pdo),
    new RepoSnapshotRepository($pdo),
    new HttpGitHubClient((string)$config->get('github.token', '')),
    $clock,
    new RateLimiter(new RateLimitRepository($pdo), $clock),
    $config,
);
$r = $service->syncAll();
fwrite(STDOUT, "synced ok={$r['ok']} failed={$r['failed']}\n");
