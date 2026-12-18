# 03. データベース設計

MySQL 5.7以上（MariaDB 10.3以上）を前提にします。文字コードは`utf8mb4`、照合順序は`utf8mb4_unicode_ci`、エンジンは`InnoDB`です。日時はすべてUTCで保存し、表示するときに日本時間に直します。

## 1. ER図

```mermaid
erDiagram
  users ||--o{ project_members : ""
  projects ||--o{ project_members : ""
  projects ||--o{ project_origins : ""
  projects ||--o{ project_tags : ""
  tags ||--o{ project_tags : ""
  users ||--o{ user_tags : ""
  tags ||--o{ user_tags : ""
  projects ||--o{ project_images : ""
  projects ||--o{ project_invites : ""

  projects ||--o{ reviews : "レビューされる"
  users ||--o{ reviews : "書く"
  reviews ||--o{ review_pins : ""
  review_pins ||--o| pin_insights : "AIの読み取り"
  reviews ||--o{ review_helpful : ""
  reviews ||--o| review_unlocks : ""
  reviews ||--o{ review_reports : ""
  reviews ||--o{ review_sessions : ""

  projects ||--o{ behavior_sessions : ""
  behavior_sessions ||--o{ behavior_events : ""
  reviews |o--o{ behavior_sessions : "レビュー中の行動"
  projects ||--o{ behavior_daily : ""
  projects ||--o{ behavior_click_cells : ""

  projects ||--o{ update_logs : ""
  update_logs ||--o{ update_log_reviews : ""
  reviews ||--o{ update_log_reviews : ""

  projects ||--o{ ai_suggestions : ""
  ai_suggestions ||--o{ ai_suggestion_items : ""

  projects ||--o{ repo_snapshots : ""
  users ||--o{ notifications : ""
  users ||--o{ mcp_tokens : ""
  users ||--o{ user_identities : ""
  users ||--o{ mcp_grants : ""
  users ||--o{ email_changes : ""
  oauth_clients ||--o{ mcp_grants : ""
  events ||--o{ event_entries : ""
  projects ||--o{ event_entries : ""
```

## 2. テーブル一覧

| 分類 | テーブル | 内容 |
| --- | --- | --- |
| ユーザー | `users` | アカウント |
| | `user_tags` | ユーザーの得意な技術 |
| | `user_identities` | GoogleとGitHubのアカウントとのつながり（[09_security_privacy.md](09_security_privacy.md)の2.1） |
| | `email_verifications` | メール確認のトークン（メールの確認を作るときのマイグレーションで足す） |
| | `campus_verifications` | 学内の確認のトークン（大学のメールに送る。3.22） |
| | `alumni_applications` | OB・OGの申請（3.22） |
| | `password_resets` | パスワード再設定のトークン（3.21。マイグレーション0009で足した） |
| 作品 | `projects` | 作品 |
| | `project_members` | 作品のチームメンバー（作者） |
| | `project_invites` | チームへの招待 |
| | `project_origins` | ウィジェットを許可するオリジン |
| | `project_tags` | 作品の技術タグ |
| | `project_images` | スクリーンショット |
| | `tags` | 技術タグのマスター |
| | `repo_snapshots` | GitHubから取った情報の履歴 |
| レビュー | `reviews` | レビュー本体 |
| | `review_pins` | 付箋 |
| | `pin_insights` | 付箋の写真をAIが読み取った結果（[07_ai.md](07_ai.md)の10章） |
| | `review_helpful` | 「役に立った」 |
| | `review_unlocks` | どのレビューが解放されたか |
| | `review_reports` | 通報 |
| | `review_sessions` | ウィジェットでレビューするときの一時トークン |
| 行動ログ | `behavior_sessions` | 作品を使った1回分のまとまり |
| | `behavior_events` | 生ログ（180日で削除） |
| | `behavior_daily` | 作品・画面・日ごとの集計 |
| | `behavior_click_cells` | クリック位置の集計（ヒートマップ用） |
| 改善 | `update_logs` | 更新ログ |
| | `update_log_reviews` | 更新ログと対応したレビューの関係 |
| | `ai_suggestions` | AIへの依頼1回分 |
| | `ai_suggestion_items` | AIが出した改善候補 |
| | `improvement_chats` / `improvement_chat_messages` | 付箋について作者とAIが話したやり取りの記録（[07_ai.md](07_ai.md)の9.8） |
| その他 | `notifications` | 通知 |
| | `mcp_tokens` | 自分のClaudeからつなぐための個人用トークン（[07_ai.md](07_ai.md)の9.5） |
| | `oauth_clients` | MCPでつなぐアプリの登録（[07_ai.md](07_ai.md)の9.6） |
| | `mcp_grants` | 利用者が許可したMCPのつながり（同上） |
| | `recommendations` | おすすめした作品の記録（出した、押した） |
| | `events` | 改善を評価するイベント（後で使う） |
| | `event_entries` | イベントへのエントリー |
| | `settings` | 解放ルールなどの設定 |
| | `jobs` | 定期処理の最終実行時刻 |
| | `rate_limits` | 回数制限のカウンター |
| | `audit_logs` | 運営の操作記録 |
| | `email_changes` | メールアドレスの変更の確認のトークン（3.23） |

## 3. テーブル定義

型の`BIGINT UNSIGNED`は`BIGINT U`、`DATETIME(3)`は`DT(3)`と略しています。`created_at`と`updated_at`はほぼ全テーブルにあるので、ないものだけ書いています。

### 3.1 users

| カラム | 型 | NULL | 既定値 | 説明 |
| --- | --- | --- | --- | --- |
| id | BIGINT U | NO | AUTO_INCREMENT | 主キー |
| email | VARCHAR(255) | NO | | 小文字にして保存。UNIQUE |
| password_hash | VARCHAR(255) | NO | | `password_hash()`（bcrypt）の結果 |
| display_name | VARCHAR(50) | NO | | 表示名 |
| role | ENUM('member','admin') | NO | 'member' | 権限 |
| affiliation | ENUM('campus','alumni','pending') | NO | 'pending' | 学内、OB・OG、承認待ち |
| grade | TINYINT U | YES | NULL | 学年（任意） |
| bio | VARCHAR(300) | YES | NULL | 自己紹介 |
| email_verified_at | DT(3) | YES | NULL | メール確認日時 |
| password_set | TINYINT(1) | NO | 1 | 自分でパスワードを決めたか。GoogleやGitHubだけで登録した人は0（`password_hash`には使われない乱数が入っている）。S-22でパスワードを決めたら1 |
| avatar_path | VARCHAR(255) | YES | NULL | プロフィール画像。`storage/uploads/`からの相対パス（`avatars/12.jpg`）。なければ頭文字の丸を出す |
| avatar_updated_at | DT(3) | YES | NULL | プロフィール画像を変えた日時。画像のURLの`?v=`に使う（変えたらすぐ新しい画像が出るように） |
| notify_email | TINYINT(1) | NO | 1 | メール通知を受け取るか |
| last_login_at | DT(3) | YES | NULL | |
| deleted_at | DT(3) | YES | NULL | 退会日時（論理削除） |
| created_at / updated_at | DT(3) | NO | CURRENT_TIMESTAMP(3) | |

インデックス：`UNIQUE(email)`

`auth_version`（`INT U`、既定値0）は、アカウントを渡し直したときに増やします。セッションに入れた値と違えば、そのセッションは使えません（[09_security_privacy.md](09_security_privacy.md)の2.1）。

`user_identities`：`id`、`user_id`、`provider ENUM('google','github')`、`subject`（サービスの中でのID）、`email`、`created_at`。`UNIQUE(provider, subject)`、`UNIQUE(user_id, provider)`。

### 3.2 tags / user_tags / project_tags

`tags`

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | INT U | 主キー |
| name | VARCHAR(50) | 表示名（React、FastAPIなど）。UNIQUE |
| slug | VARCHAR(50) | 小文字英数字。UNIQUE |
| category | ENUM('language','framework','infra','ai','other') | 絞り込み用 |

`user_tags`：`user_id`、`tag_id`。主キーは`(user_id, tag_id)`。
`project_tags`：`project_id`、`tag_id`。主キーは`(project_id, tag_id)`、`INDEX(tag_id)`。

### 3.3 projects

| カラム | 型 | NULL | 既定値 | 説明 |
| --- | --- | --- | --- | --- |
| id | BIGINT U | NO | AUTO_INCREMENT | |
| slug | VARCHAR(64) | NO | | URL用。UNIQUE |
| title | VARCHAR(80) | NO | | 作品名 |
| summary | VARCHAR(140) | NO | | 一覧に出す概要 |
| description | TEXT | YES | NULL | 説明（Markdown） |
| deploy_url | VARCHAR(500) | NO | | デプロイ先 |
| repo_url | VARCHAR(500) | YES | NULL | GitHubリポジトリ |
| repo_owner | VARCHAR(100) | YES | NULL | `repo_url`から取り出す |
| repo_name | VARCHAR(100) | YES | NULL | |
| origin_type | ENUM('hackathon','personal','class','other') | NO | 'hackathon' | 出どころ |
| origin_label | VARCHAR(100) | YES | NULL | 例：第4回学内ハッカソン |
| visibility | ENUM('public','private') | NO | 'public' | |
| widget_key | CHAR(32) | NO | | ウィジェット用の公開キー。UNIQUE |
| widget_connected_at | DT(3) | YES | NULL | ウィジェットから初めて通信が来た日時 |
| tracking_enabled | TINYINT(1) | NO | 1 | 行動ログを取るか（作者が切れる） |
| last_commit_at | DT(3) | YES | NULL | GitHubの最終コミット |
| last_update_log_at | DT(3) | YES | NULL | 最後の更新ログ |
| repo_synced_at | DT(3) | YES | NULL | 最後にGitHubと同期した日時 |
| review_count | INT U | NO | 0 | 提出済みレビュー数（集計用キャッシュ） |
| thumbnail_path | VARCHAR(255) | YES | NULL | サムネイルの画像（`storage/uploads/`からの相対パス）。ないときはNULL |
| thumbnail_source | ENUM('upload','og','github','readme') | YES | NULL | サムネイルをどこから取ったか。`upload`は作者が選んだ画像で、自動で取り直しても上書きしない |
| thumbnail_checked_at | DT(3) | YES | NULL | 最後にサムネイルを探した日時。NULLの作品は定期処理が探す（登録したときと、デプロイ先URLかGitHubリポジトリを変えたときにNULLへ戻す） |
| created_by | BIGINT U | NO | | `users.id` |
| deleted_at | DT(3) | YES | NULL | |

インデックス：`UNIQUE(slug)`、`UNIQUE(widget_key)`、`INDEX(visibility, deleted_at, created_at)`、`INDEX(review_count)`、`INDEX(last_commit_at)`

### 3.4 project_members / project_invites

`project_members`

| カラム | 型 | 説明 |
| --- | --- | --- |
| project_id | BIGINT U | |
| user_id | BIGINT U | |
| role | ENUM('owner','member') | ownerは作品の削除とメンバー管理ができる |
| joined_at | DT(3) | |

主キー：`(project_id, user_id)`、`INDEX(user_id)`

`project_invites`

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| email | VARCHAR(255) | 招待先 |
| token_hash | CHAR(64) | トークンのSHA-256。生のトークンはメールのURLにだけ入れる |
| invited_by | BIGINT U | |
| expires_at | DT(3) | 7日後（`limits.invite_valid_days`） |
| accepted_at | DT(3) NULL | |

取り消した招待と、同じメールアドレスへ送り直したときの前の招待は、行ごと消します。人数の上限（[08_business_rules.md](08_business_rules.md)の3.1）は、`project_members`と、`accepted_at`がNULLで期限内の`project_invites`を合わせて数えます。

### 3.5 project_origins / project_images

`project_origins`：`id`、`project_id`、`origin VARCHAR(255)`（`https://example.vercel.app`のようにスキーム＋ホスト＋ポートだけ）。`UNIQUE(project_id, origin)`、`INDEX(origin)`。
`project_images`：`id`、`project_id`、`path VARCHAR(255)`（`storage/uploads/`からの相対パス）、`width`、`height`、`sort_order TINYINT`。

### 3.6 repo_snapshots

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| fetched_at | DT(3) | |
| default_branch | VARCHAR(100) | |
| last_commit_at | DT(3) NULL | 既定のブランチの最新のコミットの日時（ほかのブランチへのpushは数えない）。空のリポジトリはNULL |
| commits_last_30d | INT U | 既定のブランチの、直近30日のコミット数 |
| is_public | TINYINT(1) NULL | 取得時点で公開か。通信に失敗して分からなかったときはNULL |
| error | VARCHAR(255) NULL | 取得に失敗した理由 |

継続度の分析に使うので、上書きせず履歴として残します。`INDEX(project_id, fetched_at)`

### 3.7 reviews

| カラム | 型 | NULL | 既定値 | 説明 |
| --- | --- | --- | --- | --- |
| id | BIGINT U | NO | | |
| project_id | BIGINT U | NO | | |
| reviewer_id | BIGINT U | NO | | |
| status | ENUM('draft','submitted','hidden') | NO | 'draft' | hiddenは運営が非表示にしたもの |
| stuck_point | TEXT | YES | NULL | 詰まったところ |
| good_point | TEXT | YES | NULL | 良かったところ |
| one_fix | TEXT | YES | NULL | 1つ直すなら。今は画面で書かない。前に書かれたレビューのために残す（提出には付箋が1枚以上要る） |
| free_text | TEXT | YES | NULL | 自由記述 |
| target_page | VARCHAR(500) | YES | NULL | 付箋がないときに選んだ画面（主な画面のパス、`other`、または100字以内の自由記入） |
| category | ENUM('bug','usability','feature','performance','other') | YES | NULL | AIが分類 |
| device_type | ENUM('pc','mobile','tablet','unknown') | NO | 'unknown' | |
| browser | VARCHAR(50) | YES | NULL | |
| via_widget | TINYINT(1) | NO | 0 | 作品の画面上で書いたか |
| is_anonymous | TINYINT(1) | NO | 0 | |
| author_status | ENUM('none','planned','done','wontfix') | NO | 'none' | 作者の対応状況 |
| counts_for_credit | TINYINT(1) | NO | 0 | 解放の数に数えるか（提出したレビューはすべて1。前は同じ作品で2件目以降を0にしていた） |
| submitted_at | DT(3) | YES | NULL | |
| editable_until | DT(3) | YES | NULL | 提出から24時間 |

インデックス：`INDEX(project_id, status, submitted_at)`、`INDEX(reviewer_id, status)`、`INDEX(reviewer_id, project_id)`

### 3.8 review_pins

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| review_id | BIGINT U | |
| page_url | VARCHAR(1000) | 付箋を貼った画面のURL（クエリのトークンは除く） |
| page_path | VARCHAR(500) | パスだけ。集計用 |
| selector | VARCHAR(1000) | 要素のCSSセレクター |
| el_x_ratio | DECIMAL(6,5) | 要素の中の位置（0〜1） |
| el_y_ratio | DECIMAL(6,5) | |
| page_x | INT | ページ全体での位置（px） |
| page_y | INT | |
| viewport_w | SMALLINT U | 画面の幅 |
| viewport_h | SMALLINT U | |
| scroll_x | INT | 貼ったときのスクロール位置（px）。0002で追加 |
| scroll_y | INT | |
| comment | TEXT | 付箋のコメント（1字以上500字以下） |
| screenshot_path | VARCHAR(255) NULL | スクリーンショット画像 |
| sort_order | SMALLINT U | 貼った順 |
| fixed_at | DATETIME(3) NULL | 作者が「直した」の印を付けた時刻。外したらNULL。0008で追加 |

`INDEX(review_id)`

S-19で写真を選んで貼った付箋も、この表に入れます。`page_x`、`page_y`は写真の左上からの位置、`viewport_w`、`viewport_h`は送った写真の大きさ（どちらもpx）で、写真は`screenshot_path`です。列は足しません。

### 3.8.1 pin_insights

付箋の写真をAIが読み取った結果です（[07_ai.md](07_ai.md)の10章）。1枚の付箋に1行です。0014で追加します。

| カラム | 型 | 説明 |
| --- | --- | --- |
| pin_id | BIGINT U | 主キー。`review_pins.id` |
| project_id | BIGINT U | まとめるときに使う |
| status | ENUM('queued','running','done','failed') | |
| screen | VARCHAR(40) NULL | どんな画面か |
| screen_key | VARCHAR(40) NULL | `screen`の空白をつめ、英字を小文字にしたもの。まとめる鍵 |
| element | VARCHAR(40) NULL | 指摘の対象のUI要素 |
| element_key | VARCHAR(40) NULL | `element`を同じように整えたもの |
| request | VARCHAR(120) NULL | どう直してほしいのか |
| category | ENUM('bug','usability','feature','performance','other') NULL | |
| confidence | ENUM('high','low') NULL | |
| model | VARCHAR(64) NULL | 実際に使ったモデル |
| input_tokens | INT U | 月の費用を数えるため。失敗しても、AIに届いていれば入れる |
| output_tokens | INT U | |
| error | VARCHAR(255) NULL | 失敗した理由（運営が見る） |
| started_at | DATETIME(3) NULL | `running`にした時刻 |
| created_at | DATETIME(3) | |
| updated_at | DATETIME(3) | |

`INDEX(status, created_at)`、`INDEX(project_id, screen_key)`。付箋をはがしたら一緒に消します。

### 3.9 review_helpful / review_reports

`review_helpful`：`review_id`、`user_id`、`created_at`。主キー`(review_id, user_id)`。作者だけが付けられます。

`review_reports`：`id`、`review_id`、`reporter_id`、`reason ENUM('abuse','spam','personal_info','other')`、`detail VARCHAR(500)`、`resolved_at`、`resolved_by`、`resolution ENUM('hidden','kept') NULL`。

### 3.10 review_unlocks

| カラム | 型 | 説明 |
| --- | --- | --- |
| review_id | BIGINT U | 主キー。解放されたレビュー |
| project_id | BIGINT U | |
| reason | ENUM('credit','all_mode','exempt','admin') | 解放の理由 |
| credit_review_id | BIGINT U NULL | 1対1方式で、どのレビュー（作者側が書いたもの）と引き換えたか |
| unlocked_at | DT(3) | |

`INDEX(project_id)`、`UNIQUE(project_id, credit_review_id)`（1件のクレジットは、1つの作品の中では1回しか使えない）

解放は作品（チーム）単位です。チームの誰かが他の作品にレビューを書くと、チーム全員がそのクレジットを使えます。詳しくは[08_business_rules.md](08_business_rules.md)。

### 3.11 review_sessions

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| review_id | BIGINT U | 下書きレビュー |
| project_id | BIGINT U | |
| reviewer_id | BIGINT U | |
| token_hash | CHAR(64) | URLに付ける一時トークンのSHA-256 |
| expires_at | DT(3) | 発行から15分。ウィジェットが受け取ると、そこから3時間に延長 |
| activated_at | DT(3) NULL | ウィジェットが初めて使った日時 |

`UNIQUE(token_hash)`

### 3.12 behavior_sessions

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| session_uid | CHAR(36) | ウィジェットが作るUUID。sessionStorageに保存 |
| review_id | BIGINT U NULL | レビュー中なら下書きのID |
| device_type | ENUM('pc','mobile','tablet','unknown') | |
| viewport_w / viewport_h | SMALLINT U | 最初の画面サイズ |
| started_at | DT(3) | |
| last_seen_at | DT(3) | |
| page_count | SMALLINT U | 見た画面の数 |
| event_count | INT U | |

`UNIQUE(project_id, session_uid)`、`INDEX(project_id, started_at)`、`INDEX(review_id)`

IPアドレスとユーザーエージェントの生の値は保存しません。

### 3.13 behavior_events

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| session_id | BIGINT U | |
| type | ENUM('pageview','click','scroll','leave','error') | |
| page_path | VARCHAR(500) | クエリとハッシュは除く |
| selector | VARCHAR(500) NULL | clickのとき |
| x_ratio / y_ratio | DECIMAL(6,5) NULL | 画面に対するクリック位置（0〜1） |
| scroll_depth | TINYINT U NULL | 0〜100（%） |
| duration_ms | INT U NULL | leaveのとき、その画面にいた時間 |
| occurred_at | DT(3) | ブラウザでの発生時刻 |

`INDEX(project_id, occurred_at)`、`INDEX(session_id, occurred_at)`

一番データが増えるテーブルです。生ログは180日で消し、`behavior_daily`と`behavior_click_cells`に集計を残します。

### 3.14 behavior_daily / behavior_click_cells

`behavior_daily`

| カラム | 型 | 説明 |
| --- | --- | --- |
| project_id | BIGINT U | |
| date | DATE | 日本時間の日付 |
| page_path | VARCHAR(500) | |
| sessions | INT U | その画面を見たセッション数 |
| pageviews | INT U | |
| avg_duration_ms | INT U | |
| avg_scroll_depth | TINYINT U | |
| exits | INT U | その画面で離脱した数 |

主キー：`(project_id, date, page_path(191))`

`behavior_click_cells`：`project_id`、`page_path`、`device_class ENUM('pc','mobile')`、`cell_x TINYINT`（0〜19）、`cell_y TINYINT`（0〜19）、`clicks INT`。画面を20×20に区切ったヒートマップです。主キー：`(project_id, page_path(191), device_class, cell_x, cell_y)`

### 3.15 update_logs / update_log_reviews

`update_logs`

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| author_id | BIGINT U | |
| title | VARCHAR(100) | |
| body | TEXT | Markdown |
| change_url | VARCHAR(500) NULL | コミットやPRのURL |
| published_at | DT(3) | |

`update_log_reviews`：`update_log_id`、`review_id`。主キー`(update_log_id, review_id)`、`INDEX(review_id)`。

`update_log_drafts`：AIがMCPの`save_update_log_draft`で書いた、改善の記録の下書き（[07_ai.md](07_ai.md)の9.2）。作者が公開すると`update_logs`を作り、この行は消す

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| user_id | BIGINT U | 書かせた作者 |
| mcp_grant_id | BIGINT U NULL | どのAIのつながりで書いたか（`client_name`を出すため） |
| title | VARCHAR(100) | |
| body | TEXT | 直したところ、工夫したことと考えたこと（Markdown） |
| change_url | VARCHAR(500) NULL | |
| review_ids | JSON | もとにしたレビューのID。公開のときに、作者が読めるものか確かめ直す |
| pin_ids | JSON | もとにした付箋のID。公開のときに、作者が読めるものか確かめ直し、`fixed_at`を付ける |
| created_at | DT(3) | `INDEX(project_id, created_at)` |

`update_log_pins`：`update_log_id`、`pin_id`。主キー`(update_log_id, pin_id)`、`INDEX(pin_id)`。更新ログを公開したときに、もとにした付箋を記録する（どの直しで緑になったかを残すため）

### 3.15.1 improvement_chats / improvement_chat_messages

付箋1枚（付箋のない前のレビューは1件）について作者とAIが話したやり取りを、AIがMCPの`save_improvement_chat`で送ったまま残す（[07_ai.md](07_ai.md)の9.8）。読めるのは話した作者だけ。

`improvement_chats`：1行が1つの会話

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| pin_id | BIGINT U NULL | どの付箋の話か |
| review_id | BIGINT U NULL | 付箋のない前のレビューの話のとき、そのレビュー。`pin_id`とどちらか1つ |
| user_id | BIGINT U | 話した作者 |
| mcp_grant_id | BIGINT U NULL | どのAIのつながりか（AIの名前を出すため。個人用トークンのときはNULL） |
| message_count | SMALLINT U | 発言の数。上限（`mcp.chat_messages_max`）を見るため |
| created_at | DT(3) | |
| updated_at | DT(3) | 最後に記録した時刻 |

`INDEX(project_id, user_id, updated_at)`、`INDEX(user_id)`

`improvement_chat_messages`

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| chat_id | BIGINT U | |
| role | ENUM('user','assistant') | 作者の発言か、AIの答えか |
| body | MEDIUMTEXT | AIが送った文（`mcp.chat_message_max`字まで） |
| created_at | DT(3) | |

`INDEX(chat_id, id)`。会話を消すと、その発言も消す。作品を消したときも消す

### 3.16 ai_suggestions / ai_suggestion_items

`ai_suggestions`

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| project_id | BIGINT U | |
| requested_by | BIGINT U | |
| status | ENUM('queued','running','done','failed') | |
| model | VARCHAR(64) | 使ったモデル名 |
| input_summary | JSON | 入力に使ったレビュー件数、ファイル数、文字数など |
| input_tokens / output_tokens | INT U NULL | |
| raw_output | MEDIUMTEXT NULL | 検証前の出力（調査用、30日で消す） |
| error | VARCHAR(500) NULL | |
| started_at / finished_at | DT(3) NULL | |

`INDEX(project_id, created_at)`

`ai_suggestion_items`

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| suggestion_id | BIGINT U | |
| rank | TINYINT U | 優先度の順位（1が最優先） |
| title | VARCHAR(120) | |
| rationale | TEXT | 理由 |
| evidence_review_ids | JSON | 根拠にしたレビューのID |
| evidence_behavior | TEXT NULL | 根拠にした行動データの説明 |
| consistency | ENUM('consistent','not_reached','unclear') | レビューと行動ログが合っているか |
| consistency_note | VARCHAR(300) NULL | |
| related_files | JSON | 関係しそうなファイルのパス |
| steps | JSON | 手順（文字列の配列） |
| prompt | TEXT | 作者が自分のAIツールに貼るためのプロンプト |
| effort | ENUM('S','M','L') | 手間の目安 |
| decision | ENUM('none','adopted','skipped') | 作者の判断 |
| decided_at | DT(3) NULL | |

### 3.17 notifications

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| user_id | BIGINT U | 受け取る人 |
| type | VARCHAR(40) | `review.received`、`update_log.published`、`review.helpful`、`project.reminder`など |
| payload | JSON | 表示に使う値（作品名、リンク先など） |
| read_at | DT(3) NULL | |
| emailed_at | DT(3) NULL | |
| email_failed_at | DT(3) NULL | メールを送れなかった時刻。時間をおいてもう一度試す |

`INDEX(user_id, read_at, created_at)`

### 3.18 events / event_entries

今回は入れ物だけ作ります。`events`：`id`、`name`、`description`、`entry_starts_at`、`entry_ends_at`、`held_at`、`status ENUM('draft','open','closed','done')`。`event_entries`：`id`、`event_id`、`project_id`、`note TEXT`、`submitted_at`、`UNIQUE(event_id, project_id)`。

### 3.19 settings / jobs / rate_limits / audit_logs

`settings`：`key VARCHAR(64)`（主キー）、`value JSON`。初期値は次のとおりです。

| key | 初期値 | 説明 |
| --- | --- | --- |
| `unlock.mode` | `"one_for_one"` | `all_after_one`（1件書けば全部）か`one_for_one`（1件ごとに1件） |
| `unlock.exempt_roles` | `["admin"]` | 解放ルールの対象外にする書き手 |
| `unlock.alumni_counts` | `true` | OB・OGのレビューもロック対象にするか |
| `review.edit_hours` | `24` | |
| `ai.daily_limit_per_project` | `3` | |
| `ai.model` | `"claude-sonnet-5-5"` | 導入時にAnthropicのドキュメントで最新のモデル名を確認する |
| `pin_insight.model` | `"claude-haiku-5-5"` | 付箋の写真を読み取るモデル（[07_ai.md](07_ai.md)の10章）。画像を読める小さいモデル |
| `pin_insight.per_run` | `5` | 1分ごとの仕事で読み取る件数の上限 |
| `pin_insight.image_max_px` | `1024` | AIに送る写真の長い辺 |
| `pin_insight.known_screens` | `30` | AIに渡す、これまでの画面の名前の数 |
| `tracking.retention_days` | `180` | |
| `reminder.days_since_update` | `14` | 最後の活動からこの日数なにもなければ、止まりそうな作品として通知する（[08_business_rules.md](08_business_rules.md)の4.1） |
| `reminder.interval_days` | `30` | 同じ作品への通知の間隔 |
| `project.dormant_days` | `90` | 最後の活動からこの日数なにもなければ休止中 |
| `mcp.per_minute` | `30` | MCP（`/api/mcp`）を1人が1分に呼べる回数 |
| `mcp.chat_message_max` | `20000` | AIとの会話の記録で、1つの発言の文字数の上限（[07_ai.md](07_ai.md)の9.8） |
| `mcp.chat_messages_max` | `300` | 1つの会話に記録できる発言の数 |
| `mcp.chat_turn_messages_max` | `10` | `save_improvement_chat`を1回呼ぶときに送れる発言の数 |
| `mcp.chat_prompt_max` | `1500` | 「AI改善提案」でAIに渡す頼む文の文字数の上限 |
| `badge.popular_reviews` | `10` | 自分の作品に届いたレビューの合計がこの数以上の人のアイコンを、青く光らせる（[05_screens.md](05_screens.md)の3章） |
| `recommend.weight_tech` | `0.5` | レビュアーの推薦で、技術の近さの重み（[10_analytics.md](10_analytics.md)の5章） |
| `recommend.weight_few_reviews` | `0.3` | レビューの少なさの重み |
| `recommend.weight_recency` | `0.2` | 新しさの重み |
| `recommend.half_life_days` | `14` | 新しさが半分になる日数 |
| `metrics.update_window_days` | `30` | 最初のレビューからこの日数のうちに活動があれば、レビューを受けて更新されたとみなす（[10_analytics.md](10_analytics.md)の2.3の3） |
| `metrics.month_days` | `30` | 開始からこの日数を過ぎたあとに活動があれば、1か月後も更新があるとみなす（2.3の5） |
| `metrics.unlock_min_days` | `14` | 解放のあとに書かれたレビューの割合を、解放からこの日数以上たったチームに絞っても出す（2.3の2の内訳） |
| `metrics.period_days` | `30` | 運営ダッシュボードの、レビューを書いた人の割合を数える期間（[10_analytics.md](10_analytics.md)の2.2） |
| `metrics.zero_review_days` | `14` | 登録からこの日数以上たってレビューが0件の作品を数える（2.2） |
| `metrics.small_sample_projects` | `20` | 作品がこの数より少ないうちは、運営ダッシュボードで割合ではなく数で見せる（2.3の注意） |
| `survival.inactive_days` | `30` | 最後の活動からこの日数以上なにもなければ、止まったとみなす（3.1） |
| `analytics.dashboard` | なし | 運営ダッシュボードの計算結果。`GET /admin/dashboard`が書き込む（3.4） |

`jobs`：`name`（主キー）、`last_started_at`、`last_finished_at`、`last_status`、`last_error`。`last_finished_at`が`last_started_at`より前（またはNULL）なら実行中とみなし、次を始めません。行を`FOR UPDATE`で押さえてから確かめます。処理の途中で落ちたときに永久に止まらないよう、`last_started_at`から決まった時間（`config.php`の`jobs.stale_sec`、既定30分。GitHub同期は長め）が過ぎたら、止まったものとみなして次を始めます。

`rate_limits`：`bucket VARCHAR(100)`（`login:<メールアドレスのハッシュ>`など。AI改善提案の1日の回数は`ai_suggestions`から数える）、`window_start DT`、`count INT`。主キー`(bucket, window_start)`。
`audit_logs`：`id`、`actor_id`、`action`、`target_type`、`target_id`、`meta JSON`、`created_at`。

### 3.20 recommendations

おすすめした作品を、1人に1作品ずつ1行で残します。押したかどうかもここに入れます。提出したかどうかは、`reviews`と突き合わせて分析のときに出します（[10_analytics.md](10_analytics.md)の5章）。

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| user_id | BIGINT U | おすすめを見た人 |
| project_id | BIGINT U | おすすめした作品 |
| placement | ENUM('top','after_submit') | 出した場所。S-01の帯か、S-09の提出後か |
| position | TINYINT U | 何番目に出したか（1から） |
| score | DECIMAL(6,4) | 点数 |
| tech / few_reviews / recency | DECIMAL(5,4) | 点数の内訳（どれも0〜1） |
| shown_at | DT(3) | 出した日時 |
| clicked_at | DT(3) NULL | 初めて押した日時 |

`INDEX(user_id, project_id, placement, shown_at)`、`INDEX(shown_at)`

同じ人に同じ場所で同じ作品を1時間以内にもう一度出したときは、新しい行を作らず前の行を使います（`config.php`の`limits.recommend_log_dedupe_sec`）。トップを開き直すたびに行が増えて、押した割合が低く見えるのを防ぐためです。1行は100バイトほどで、1日に数百行の見込みなので、消さずに残します。

### 3.21 password_resets

パスワードの再設定（S-05、[04_api.md](04_api.md)の`POST /auth/password/forgot`、`POST /auth/password/reset`）のトークンです。トークンそのものは保存せず、SHA-256だけを入れます（[09_security_privacy.md](09_security_privacy.md)の2章）。

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| user_id | BIGINT U | 再設定する人 |
| token_hash | CHAR(64) | トークンのSHA-256 |
| expires_at | DT(3) | 使える期限。送ってから`config.php`の`limits.password_reset_valid_min`（60分）後 |
| used_at | DT(3) NULL | 使った日時。再設定したら、その人の使っていない行をすべて埋める（前に送ったリンクも使えなくする） |
| created_at | DT(3) | |

`UNIQUE(token_hash)`、`INDEX(user_id)`

再設定すると、`users.auth_version`を増やしてほかのログイン中のセッションを切り、MCPのトークンも止めます（3.1）。メールのリンクを開けたので、`email_verified_at`が空なら埋めます。

### 3.23 email_changes

メールアドレスの変更（S-22、[04_api.md](04_api.md)の`POST /me/email`、`POST /email-change/confirm`）の確認のトークンです。新しいアドレスに届いたリンクを開くまで、`users.email`は変えません。

| カラム | 型 | 説明 |
| --- | --- | --- |
| id | BIGINT U | |
| user_id | BIGINT U | 変える人 |
| new_email | VARCHAR(255) | 新しいアドレス（小文字にして保存） |
| token_hash | CHAR(64) | トークンのSHA-256 |
| expires_at | DT(3) | 使える期限。送ってから`config.php`の`limits.email_change_valid_min`（60分）後 |
| used_at | DT(3) NULL | 使った日時。新しく頼んだら、その人の使っていない行をすべて埋める（前に送ったリンクを使えなくする） |
| created_at | DT(3) | |

`UNIQUE(token_hash)`、`INDEX(user_id)`

変えたら`users.email`を新しいアドレスにし、`email_verified_at`を埋めます。その人の使っていない`password_resets`も使えなくします（前のアドレスに届いた再設定のリンクで入られないように）。所属（`affiliation`）は変えません。学内かどうかは、大学のメールの確認（3.22）で決めます。

## 4. マイグレーション

- `server/migrations/`に`0001_init.sql`、`0002_xxx.sql`のように番号順で置きます
- 適用済みの番号は`schema_migrations(version, applied_at)`に記録します
- `php bin/migrate.php`で未適用のものを順に流します。SSHがない場合は、同じSQLをphpMyAdminから流します
- 一度サーバーに流したファイルは書き換えません。変えるときは新しい番号のファイルを足します
- 1つのファイルには、なるべく1つのテーブルの変更だけを書きます（途中で失敗したときに残るものを少なくするため）

### マイグレーションが途中で失敗したとき

MySQLのDDL（`CREATE TABLE`など）は1文ごとに自動でコミットされるので、途中で失敗すると、それより前の文で作ったものが残ります。`schema_migrations`には記録されないので、そのまま流し直すと1文目の`CREATE TABLE`が「Table already exists」で失敗します。

1. エラーに出た「◯◯.sqlの◯文目」を見て、そのファイルの1文目から失敗した文の前までで作られたテーブルや列を確かめます
2. それらを`DROP TABLE`や`ALTER TABLE ... DROP COLUMN`で消します（本番では、先にバックアップを取ります）
3. 誤りを直したファイルで、もう一度`php bin/migrate.php`を流します

## 5. 初期データ

- `tags`：React、Next.js、Vue、TypeScript、JavaScript、Python、FastAPI、Flask、Django、PHP、Laravel、Go、Firebase、Supabase、PostgreSQL、MySQL、Vercel、Render、OpenAI API、Claude API、Gemini API、Power Platform、Unity、その他
- `settings`：上の表の初期値
- 運営アカウント1件（メールアドレスとパスワードは`config.php`から読む）。同じメールのユーザーがすでにいるときは、何も変えません。本番では、見本のままのパスワードと短いパスワードは使えません

## 6. 容量の見積もり

| データ | 1件 | 件数（1年） | 合計 |
| --- | --- | --- | --- |
| behavior_events | 約200バイト | 1日1万件×100作品×180日（上限） | 最大約36GB |
| 付箋のスクリーンショット | 約150KB（JPEG、幅1280pxに縮小） | 3,000枚 | 約450MB |

行動ログは上限まで行くと1台のEC2では重すぎます。実際はほとんどの作品で1日数百件と見込んでいますが、次の対策を入れます。

- 1セッションあたりのイベント数を500件までにする
- スクロールは25%刻みでしか記録しない
- 1作品1日あたり2万件を超えたら、それ以降はサンプリング（10件に1件）する
- 保存期間を設定で短くできるようにする

### 3.22 campus_verifications / alumni_applications

学内とOB・OGの確認です（[05_screens.md](05_screens.md)のS-12、S-12c、S-18）。

`campus_verifications`：`id`、`user_id`、`email VARCHAR(255)`（確認のメールを送った大学のアドレス）、`token_hash CHAR(64)`（SHA-256。生のトークンはメールにだけ書く）、`expires_at`（送ってから1時間。`config.php`の`limits.campus_verify_ttl_sec`）、`verified_at`、`created_at`。`UNIQUE(token_hash)`、`KEY(user_id)`。確かめたら`users.affiliation`を`campus`にする。同じ人へ送れるのは1時間に3回まで（`limits.campus_verify_per_hour`）。大学のドメインは`config.php`の`campus_email_domains`から読み、コードやリポジトリに書かない

`alumni_applications`：`id`、`user_id`、`name VARCHAR(50)`（在学中の名前）、`graduation_year SMALLINT`、`status ENUM('pending','approved','rejected')`、`reject_reason VARCHAR(300) NULL`、`reviewed_by`、`reviewed_at`、`created_at`、`updated_at`。`KEY(status, created_at)`、`KEY(user_id)`。申請中（`pending`）は1人1件まで。承認したら`users.affiliation`を`alumni`にし、`audit_logs`に残す
