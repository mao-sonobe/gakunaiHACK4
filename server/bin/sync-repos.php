<?php

declare(strict_types=1);

// 1日1回の GitHub 同期（docs/02_architecture.md の定期処理）。scheduler から php bin/sync-repos.php で呼ぶ

use Fbp\GitHub\HttpGitHubClient;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RepoSnapshotRepository;
use Fbp\Service\RepoSyncService;
use Fbp\Support\Clock;

require __DIR__ . '/bootstrap.php';

$service = new RepoSyncService(
    new ProjectRepository($pdo),
    new RepoSnapshotRepository($pdo),
    new HttpGitHubClient((string)$config->get('github.token', '')),
    new Clock(),
);
$r = $service->syncAll();
fwrite(STDOUT, "synced ok={$r['ok']} failed={$r['failed']}\n");
