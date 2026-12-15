<?php

declare(strict_types=1);

// worker コンテナで動かし続ける（docs/02_architecture.md の5.1）
// AI改善提案の待ち行列はまだないので、今は待つだけ
require __DIR__ . '/bootstrap.php';

while (true) {
    sleep(30);
}
