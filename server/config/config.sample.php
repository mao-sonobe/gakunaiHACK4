<?php

declare(strict_types=1);

// これをconfig.phpにコピーして値を埋める。config.phpはGitに入れない（docs/09_security_privacy.mdの7章）
return [
    'app' => [
        // 設置パス。サーバーのトップに置くなら ''、例：'/fbp'
        'base_path' => '',
        // ローカル（http）ではfalse。本番（https）ではtrue
        'secure_cookie' => false,
        'url' => 'http://localhost:8080',
    ],
    'db' => [
        'dsn' => 'mysql:host=db;dbname=fbp;charset=utf8mb4',
        'user' => 'fbp',
        'password' => 'fbp',
    ],
    // テスト用のDB（make testで使う）
    'test_db' => [
        'dsn' => 'mysql:host=db;dbname=fbp_test;charset=utf8mb4',
        'user' => 'fbp',
        'password' => 'fbp',
    ],
    // make seedで作る運営アカウント。本番（secure_cookieがtrue）では、見本のままのパスワードと短いパスワードは使えない
    'admin' => [
        'email' => 'admin@example.com',
        'password' => 'change-me-please',
        'display_name' => '運営',
    ],
    // 回数や文字数の上限（docs/08_business_rules.mdの5章）。config.phpに書かないキーは、この見本の値になる
    'limits' => [
        'login_max' => 5,
        'login_window_sec' => 900,
        'password_min' => 10,
        // DBの列（VARCHAR(50)）に合わせる。これより大きくしても50字までになる
        'display_name_max' => 50,
        // 最後の操作から14日でログアウト（docs/09_security_privacy.mdの2章）
        'session_lifetime_sec' => 14 * 24 * 3600,
    ],
    // 大学のメールのドメイン（docs/04_api.mdのPOST /auth/register）
    'campus_email_domains' => ['stu.example.ac.jp'],
];
