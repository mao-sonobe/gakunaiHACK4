<?php

declare(strict_types=1);

// これを config.php にコピーして値を埋める。config.php は Git に入れない（docs/09_security_privacy.md の7章）
return [
    'app' => [
        // 設置パス。サーバーのトップに置くなら ''、例：'/fbp'
        'base_path' => '',
        // ローカル（http）では false。本番（https）では true
        'secure_cookie' => false,
        'url' => 'http://localhost:8080',
    ],
    'db' => [
        'dsn' => 'mysql:host=db;dbname=fbp;charset=utf8mb4',
        'user' => 'fbp',
        'password' => 'fbp',
    ],
    // テスト用のDB（make test で使う）
    'test_db' => [
        'dsn' => 'mysql:host=db;dbname=fbp_test;charset=utf8mb4',
        'user' => 'fbp',
        'password' => 'fbp',
    ],
    // make seed で作る運営アカウント
    'admin' => [
        'email' => 'admin@example.com',
        'password' => 'change-me-please',
        'display_name' => '運営',
    ],
    // 大学のメールのドメイン（docs/04_api.md の POST /auth/register）
    'campus_email_domains' => ['stu.example.ac.jp'],
    'ai' => [
        // 改善提案のプロンプトに入れる量の上限（docs/07_ai.mdの3章）
        'prompt' => [
            'max_total_chars' => 120000,
            'max_reviews' => 30,
            'max_description_chars' => 2000,
            'max_tree_lines' => 300,
            'max_files' => 10,
            'max_file_lines' => 400,
            'max_file_total_chars' => 60000,
        ],
    ],
];
