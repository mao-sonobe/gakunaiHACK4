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
    // GitHub API のトークン（任意。空なら1時間60回まで。公開リポジトリの読み取りだけなので権限は付けない）
    'github' => [
        'token' => '',
    ],
    // 回数や文字数の上限（docs/08_business_rules.md の5章）
    'limits' => [
        'login_max' => 5,
        'login_window_sec' => 900,
        'password_min' => 10,
        'display_name_max' => 50,
        'review_submit_per_day' => 20,
        'review_text_max' => 2000,
        'review_token_ttl_sec' => 900,
        'review_session_hours' => 3,
        'pins_per_review' => 30,
        'pin_comment_max' => 500,
        'screenshot_max_bytes' => 1024 * 1024,
        'screenshot_max_width' => 1280,
        'widget_per_minute' => 120,
        'events_per_request' => 50,
        'events_per_session' => 500,
        'report_detail_max' => 500,
        'update_log_body_max' => 5000,
        'mcp_tokens_per_user' => 5,
        'origins_per_project' => 10,
        'widget_body_max_bytes' => 65536,
        'session_lifetime_sec' => 14 * 24 * 3600,
        'invite_valid_days' => 7,
    ],
    // メール：開発は 'file'（storage/mail/ に書き出す）、本番は 'smtp'
    'mail' => [
        'driver' => 'file',
        'smtp' => [
            'host' => 'smtp.example.com',
            'port' => 587,
            'user' => '',
            'password' => '',
            'secure' => 'tls',
            'from' => 'no-reply@example.com',
            'from_name' => '学内フィードバック',
        ],
    ],
    // 通知メールは、同じ人・同じ種類で、この秒数に1通まで
    'notifications' => ['email_min_interval_sec' => 3600],
    // 定期処理の間隔（秒）
    'jobs' => ['notify_email_interval_sec' => 300, 'repo_sync_interval_sec' => 86400],
    // 大学のメールのドメイン（docs/04_api.md の POST /auth/register）
    'campus_email_domains' => ['stu.example.ac.jp'],
];
