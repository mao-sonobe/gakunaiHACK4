<?php

declare(strict_types=1);

// schedulerコンテナが1分ごとに動かす（docs/02_architecture.mdの5.3）
// 定期処理はまだない。処理を足すときはjobsテーブルで最終実行時刻と実行中かどうかを見る
require __DIR__ . '/bootstrap.php';
