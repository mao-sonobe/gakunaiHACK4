<?php

declare(strict_types=1);

// 未適用のマイグレーションを番号順に流す。php bin/migrate.php [--test]
use Fbp\Repository\MigrationRepository;

require __DIR__ . '/bootstrap.php';

$applied = (new MigrationRepository($pdo))->migrate($root . '/migrations');
echo $applied === [] ? "適用するものはありません\n" : '適用しました：' . implode(', ', $applied) . "\n";
