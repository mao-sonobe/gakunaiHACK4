<?php

declare(strict_types=1);

// 初期データ（docs/03_database.md の5章）。何度流してもよい。php bin/seed.php [--test]
use Fbp\Repository\SeedRepository;

require __DIR__ . '/bootstrap.php';

$seed = new SeedRepository($pdo);
$seed->tags(require $root . '/bin/seed-data/tags.php');
$seed->settings(require $root . '/bin/seed-data/settings.php');
$seed->admin(
    (string)$config->require('admin.email'),
    password_hash((string)$config->require('admin.password'), PASSWORD_DEFAULT),
    (string)$config->get('admin.display_name', '運営'),
);
echo "初期データを入れました\n";
