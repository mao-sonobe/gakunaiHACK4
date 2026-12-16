<?php

declare(strict_types=1);

// 手元でウィジェットを試すための作品（widget/examples、:5174）を作る。本番では流さない
// php bin/seed-dev-widget.php
require __DIR__ . '/bootstrap.php';

$key = 'devsample0000000000000000000000k';
$st = $pdo->prepare('SELECT id FROM users WHERE role = ? ORDER BY id LIMIT 1');
$st->execute(['admin']);
$owner = $st->fetchColumn();
if ($owner === false) {
    exit("先に make seed で運営アカウントを作ってください\n");
}
$pdo->prepare("INSERT IGNORE INTO projects (slug, title, summary, deploy_url, widget_key, created_by)
    VALUES ('dev-ofukuro', 'おふくろの味（試し用）', 'ウィジェットを試すためのサンプル作品', 'http://localhost:5174/', ?, ?)")->execute([$key, $owner]);
$pid = $pdo->query("SELECT id FROM projects WHERE slug = 'dev-ofukuro'")->fetchColumn();
$pdo->prepare("INSERT IGNORE INTO project_members (project_id, user_id, role) VALUES (?, ?, 'owner')")->execute([$pid, $owner]);
$pdo->prepare("INSERT IGNORE INTO project_origins (project_id, origin) VALUES (?, 'http://localhost:5174')")->execute([$pid]);
echo "作品 dev-ofukuro（widget_key: {$key}）を用意しました\n";
