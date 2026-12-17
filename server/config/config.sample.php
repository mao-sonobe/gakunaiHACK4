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
    // GitHub APIのトークン（任意。空なら1時間60回まで。公開リポジトリの読み取りだけなので権限は付けない）
    'github' => [
        'token' => '',
    ],
    // 回数や文字数の上限（docs/08_business_rules.mdの5章）。config.phpに書かないキーは、この見本の値になる
    'limits' => [
        'login_max' => 5,
        'login_window_sec' => 900,
        'password_min' => 10,
        // DBの列（VARCHAR(50)）に合わせる。これより大きくしても50字までになる
        'display_name_max' => 50,
        'review_submit_per_day' => 20,
        'review_text_max' => 2000,
        'review_token_ttl_sec' => 900,
        'review_session_hours' => 3,
        'pins_per_review' => 30,
        'pin_comment_max' => 500,
        'screenshot_max_bytes' => 1024 * 1024,
        'screenshot_max_width' => 1280,
        // 画像を開くと1画素で4バイト使う。800万画素なら約32MB
        'screenshot_max_pixels' => 8000000,
        'widget_per_minute' => 120,
        'events_per_request' => 50,
        'events_per_session' => 500,
        // 作品の文字数は、DBの列の長さ（docs/03_database.mdの3.3）と同じ。大きくするときは、マイグレーションで列も広げる
        'project_title_max' => 80,
        'project_summary_max' => 140,
        'project_origin_label_max' => 100,
        'project_url_max' => 500,
        'project_description_max' => 10000,
        // 作品につけるタグと、一覧で一度に絞り込めるタグの数
        'project_tags_max' => 10,
        // 一覧の1ページの件数（docs/04_api.mdの1章）
        'list_page_size' => 20,
        'list_page_max' => 50,
        // 最後の操作から14日でログアウト（docs/09_security_privacy.mdの2章）
        'session_lifetime_sec' => 14 * 24 * 3600,
        'invite_valid_days' => 7,
        'invites_per_day' => 20,
        // GitHubの取り直しは、1つの作品で300秒に1回まで（GitHub APIの回数は全員で共有している）
        'repo_sync_max' => 1,
        'repo_sync_window_sec' => 300,
    ],
    // メール：'file'はstorage/mail/に書き出す（開発用）。SMTPは#31で足す。書かないと、本番では「メールを送れません」になる
    'mail' => ['driver' => 'file'],
    // 大学のメールのドメイン（docs/04_api.mdのPOST /auth/register）
    'campus_email_domains' => ['stu.example.ac.jp'],
];
