<?php

declare(strict_types=1);

// workerコンテナで動かし続ける（docs/02_architecture.mdの5.1）
// AI改善提案の待ち行列はまだないので、今は待つだけ
require __DIR__ . '/bootstrap.php';

while (true) {
    sleep(30);
}
