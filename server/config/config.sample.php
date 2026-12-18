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
        // 1日や1か月の区切りに使うタイムゾーン。保存する日時はUTCのまま（docs/03_database.md）
        'timezone' => 'Asia/Tokyo',
    ],
    // 分析用の書き出し（GET /admin/export/{table}）で、IDを書き出し用のIDに置き換えるときの鍵。
    // 本番では長いランダムな文字列にする（例：php -r 'echo bin2hex(random_bytes(32));'）。変えると、前に書き出したCSVとIDがつながらなくなる
    'export' => [
        'id_salt' => '',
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
    // GoogleとGitHubのログイン。IDと秘密の両方を入れたものだけ、ログイン画面にボタンが出る（作り方はdocs/11_dev_guide.md）
    // 戻り先（リダイレクトURI）には、app.url + /api/auth/google/callback と /api/auth/github/callback を登録する
    'oauth' => [
        'google' => ['client_id' => '', 'client_secret' => ''],
        'github' => ['client_id' => '', 'client_secret' => ''],
    ],
    // 回数や文字数の上限（docs/08_business_rules.mdの5章）。config.phpに書かないキーは、この見本の値になる
    'limits' => [
        'login_max' => 5,
        'login_window_sec' => 900,
        // パスワード再設定のメール：1つのアドレスに、この秒数のうちこの回数まで。リンクはこの分数だけ使える（docs/09_security_privacy.mdの2章）
        'password_reset_max' => 3,
        'password_reset_window_sec' => 3600,
        'password_reset_valid_min' => 60,
        'password_min' => 10,
        // アカウント情報（S-22）：メールアドレスの変更は1人この秒数のうちこの回数まで、リンクはこの分数だけ使える
        'email_change_max' => 3,
        'email_change_window_sec' => 3600,
        'email_change_valid_min' => 60,
        // パスワードのない人（GoogleやGitHubだけ）がメールアドレスやパスワードを変えられるのは、ログインしてからこの秒数のうち
        'reauth_window_sec' => 600,
        // プロフィール画像：受け取る大きさの上限、1人1時間に変えられる回数、保存する縦横の画素数
        'avatar_upload_max_bytes' => 1024 * 1024,
        'avatar_per_hour' => 10,
        'avatar_size' => 256,
        // DBの列（VARCHAR(50)）に合わせる。これより大きくしても50字までになる
        'display_name_max' => 50,
        'bio_max' => 300,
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
        // 作品のサムネイル（docs/04_api.mdの「サムネイル」）。保存する幅、作者が選ぶ画像の上限（画面で縮めてから送る）、
        // 外から読む画像の上限、取り直しの回数（作品ごと、1時間に）
        'thumbnail_width' => 736,
        'thumbnail_upload_max_bytes' => 2 * 1024 * 1024,
        'thumbnail_fetch_max_bytes' => 5 * 1024 * 1024,
        'thumbnail_refresh_per_hour' => 10,
        'widget_per_minute' => 120,
        'events_per_request' => 50,
        'events_per_session' => 500,
        'report_detail_max' => 500,
        // 更新ログの題とURLは、DBの列の長さと同じ（docs/03_database.mdの3.15）
        'update_log_title_max' => 100,
        'update_log_url_max' => 500,
        'update_log_body_max' => 5000,
        // 自分のAIからMCPで作る更新ログの下書き：作品ごとにこの数まで（docs/07_ai.mdの9.4）
        'update_log_drafts_max' => 20,
        'mcp_tokens_per_user' => 5,
        // GoogleとGitHubのログイン：向こうの画面から戻るまで、初めての人が表示名を決めるまでの時間
        'oauth_state_ttl_sec' => 600,
        'oauth_signup_ttl_sec' => 1800,
        // MCPをブラウザのログインでつなぐときの、コードとトークンの期限（docs/07_ai.mdの9.6）
        'oauth_code_ttl_sec' => 300,
        'oauth_access_ttl_sec' => 3600,
        'oauth_refresh_ttl_sec' => 30 * 24 * 3600,
        // 使い終わったリフレッシュトークンがこの秒数のうちに来たら、盗まれたとみなさない（同時の更新）
        'oauth_refresh_grace_sec' => 60,
        'oauth_register_per_hour' => 120,
        'oauth_unused_client_days' => 7,
        'origins_per_project' => 10,
        'widget_body_max_bytes' => 65536,
        // DBの列（VARCHAR(50)）に合わせる
        'mcp_token_name_max' => 50,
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
        // 作品一覧の検索で出すアカウントの数（GET /users）
        'account_search_max' => 5,
        'list_page_max' => 50,
        // 最後の操作から14日でログアウト（docs/09_security_privacy.mdの2章）
        'session_lifetime_sec' => 14 * 24 * 3600,
        'invite_valid_days' => 7,
        'invites_per_day' => 20,
        // 1作品のメンバーの上限。招待中（まだ受けていない、期限内）も数える（docs/08_business_rules.mdの3.1）
        'max_members' => 6,
        // GitHubの取り直しは、1つの作品で300秒に1回まで（GitHub APIの回数は全員で共有している）
        'repo_sync_max' => 1,
        'repo_sync_window_sec' => 300,
        // おすすめの作品（GET /recommendations/review-targets）の件数。既定は提出後に出す3件（docs/05_screens.md の S-09）
        'recommend_targets_default' => 3,
        'recommend_targets_max' => 10,
        // 点数を計算する候補の数の上限（新しく登録された順）
        'recommend_candidates_max' => 200,
        // 同じ人に同じ場所で同じ作品を、この秒数のうちにもう一度出したら、記録を1行にまとめる（docs/03_database.md の3.20）
        'recommend_log_dedupe_sec' => 3600,
        // 運営ダッシュボード（GET /admin/dashboard）の計算結果を使い回す秒数（docs/10_analytics.mdの3.4）
        'dashboard_cache_sec' => 3600,
    ],
    // 作者が見る行動ログの集計（docs/10_analytics.mdの2.1、GET /projects/{slug}/insights）
    'insights' => [
        // 滞在時間はこれより長いものを外す（席を離れたままのタブ）
        'max_duration_sec' => 1800,
        // 空振りクリック：同じ要素を1セッションでこの回数以上押し、そのあとこの秒数のうちに画面が変わらない
        'dead_click_min' => 3,
        'dead_click_window_sec' => 10,
        // ヒートマップのマスの数（縦横）
        'heatmap_grid' => 20,
        // ファネルに並べる画面の数
        'funnel_steps' => 5,
        // 1回の集計で読むイベントの上限。超えたら新しいものから読み、truncatedを返す。
        // 1件はPHPのメモリで1KBほどなので、5万件で50MBほど。PHPのメモリの上限（既定128MB）を超えないようにする
        'max_events' => 50000,
        // レビューから分かること（ウィジェットなしでも出る数）。始めてから送るまでがこれより長いものは、使った時間の目安から外す（開いたまま翌日に送ったものなど）
        'review_duration_max_sec' => 10800,
    ],
    // メール：開発は 'file'（storage/mail/ に書き出す）、本番は 'smtp'。書かないと、本番（secure_cookieがtrue）では「メールを送れません」になる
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
    'notifications' => [
        'email_min_interval_sec' => 3600,
        // これより古い通知はメールで送らない（受け取りを再開した人に、昔の分をまとめて送らない。送れないままの分もここであきらめる）
        'email_max_age_days' => 7,
        // 送れなかった通知を、次に試すまでの秒数
        'email_retry_sec' => 3600,
    ],
    // 定期処理の間隔と、終わらない実行を止まったとみなすまでの時間（秒）
    'jobs' => [
        'stale_sec' => 1800,
        'notify_email_interval_sec' => 300,
        'repo_sync_interval_sec' => 86400,
        // GitHub同期は作品が増えると長くかかるので、二重に動かないよう長めにする
        'repo_sync_stale_sec' => 6 * 3600,
        // 止まりそうな作品への通知（docs/08_business_rules.mdの4.1）
        'project_reminder_interval_sec' => 86400,
        // 作品のサムネイル：登録したばかりの作品と、URLを変えた作品を、1回にこの数まで
        'thumbnail_interval_sec' => 60,
        'thumbnail_per_run' => 5,
        // 付箋の写真をAIが読み取る（docs/07_ai.mdの10章）。1回の件数はsettingsのpin_insight.per_run
        'pin_insight_interval_sec' => 60,
    ],
    // 大学のメールのドメイン（docs/04_api.mdのPOST /auth/register）
    'campus_email_domains' => ['stu.example.ac.jp'],
    'ai' => [
        // AnthropicのコンソールでつくったAPIキー。本物のキーはconfig.phpにだけ書く（docs/09_security_privacy.mdの7章）
        'api_key' => '',
        // 1回の返事の長さの上限（トークン）。提案1回で約4千トークンの見込み（docs/07_ai.mdの7章）
        'max_output_tokens' => 16000,
        // 返事を待つ秒数。入力が長いと時間がかかる
        'timeout_seconds' => 180,
        // 付箋の写真から画面を読み取るか（docs/07_ai.mdの10章）。trueにすると、提出のときに写真のある付箋を待ち行列に入れる
        'pin_insight' => [
            'enabled' => false,
        ],
        // AIが安全のために依頼を断ったとき、サーバー側で別のモデルに任せ直すか
        'server_fallback' => true,
        // 月の費用の上限（ドル）。超えたら改善提案を止める（docs/07_ai.mdの7章）
        // 金額はチームで決める（docs/12_roadmap.mdの決めること5）。提案1回は約0.2ドル、直してもらうと最大で約0.4ドルの見込み
        'monthly_budget_usd' => 20,
        // モデルごとの料金（100万トークンあたりのドル）。導入時と見直すときに、Anthropicの料金ページで確かめる
        // 表にないモデルが使われたときは、表で一番高い料金で数える
        'pricing' => [
            'claude-sonnet-5-5' => ['input' => 2.00, 'output' => 10.00],
            'claude-sonnet-5' => ['input' => 2.00, 'output' => 10.00],
            // 付箋の写真の読み取り（docs/07_ai.mdの10章）。10万トークンまでの料金
            'claude-haiku-5-5' => ['input' => 0.10, 'output' => 0.50],
        ],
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
