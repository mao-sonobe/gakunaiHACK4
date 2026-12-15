<?php

declare(strict_types=1);

// Composer が使えないサーバー向けのオートローダー（docs/11_dev_guide.md の3.2）
spl_autoload_register(static function (string $class): void {
    $prefix = 'Fbp\\';
    if (strncmp($class, $prefix, strlen($prefix)) !== 0) {
        return;
    }
    $file = __DIR__ . '/' . str_replace('\\', '/', substr($class, strlen($prefix))) . '.php';
    if (is_file($file)) {
        require $file;
    }
});
