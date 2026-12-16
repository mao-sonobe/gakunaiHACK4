<?php

declare(strict_types=1);

// 初期データ（docs/03_database.mdの5章）。何度流してもよい。php bin/seed.php [--test]
use Fbp\Repository\SeedRepository;

require __DIR__ . '/bootstrap.php';

$seed = new SeedRepository($pdo);
$seed->tags(require $root . '/bin/seed-data/tags.php');
$seed->settings(require $root . '/bin/seed-data/settings.php');

$email = (string)$config->require('admin.email');
$password = (string)$config->require('admin.password');
$role = $seed->roleOf($email);
if ($role === 'admin') {
    echo "運営アカウントはもうあります（パスワードは変えていません）\n";
} elseif ($role !== null) {
    fwrite(STDERR, "admin.emailと同じメールの一般ユーザーがいるので、運営アカウントを作りませんでした。別のメールにしてください\n");
    exit(1);
} else {
    // 見本の値は公開リポジトリに載っているので、本番では使わせない
    $sample = (require $root . '/config/config.sample.php')['admin']['password'];
    if ($password === $sample || mb_strlen($password) < $config->int('limits.password_min')) {
        if ((bool)$config->get('app.secure_cookie', true)) {
            fwrite(STDERR, "admin.passwordが見本のままか、短すぎます。config.phpを直してから流し直してください\n");
            exit(1);
        }
        echo "注意：admin.passwordが見本のままか、短すぎます。本番では使えません\n";
    }
    $seed->admin($email, password_hash($password, PASSWORD_DEFAULT), (string)$config->get('admin.display_name', '運営'));
}
echo "初期データを入れました\n";
