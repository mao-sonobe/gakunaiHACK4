<?php

declare(strict_types=1);

// scheduler コンテナが1分ごとに動かす（docs/02_architecture.md の5.3）
// 定期処理はまだない。処理を足すときは jobs テーブルで最終実行時刻と実行中かどうかを見る
require __DIR__ . '/bootstrap.php';
