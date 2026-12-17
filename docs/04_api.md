# 04. API仕様

## 1. 共通ルール

- ベースURL：`https://<先生のサーバー>/<設置パス>/api`
- リクエストとレスポンスはJSON（`Content-Type: application/json; charset=utf-8`）。画像のアップロードだけ`multipart/form-data`
- 日時はISO 8601のUTC（`2026-12-15T03:00:00.000Z`）
- IDは数値ですが、JSONでは文字列で返します（JavaScriptの数値の精度対策）
- 一覧はカーソル方式のページング：`?limit=20&cursor=<前回のnext_cursor>`。`limit`の上限は50

### 認証

- プラットフォームの画面からの呼び出しは、セッションCookie（`fbp_sid`、`HttpOnly`、`Secure`、`SameSite=Lax`）で認証します
- 状態を変えるリクエスト（POST、PATCH、PUT、DELETE）には`X-CSRF-Token`ヘッダーが必要です。トークンは`GET /api/auth/me`で受け取ります。Cookieを使わない`/api/widget/*`、`/api/mcp`、`/api/oauth/register`、`/api/oauth/token`は対象外です
- ウィジェットからの呼び出しは、Cookieを使わず、`widget_key`とレビュー用トークンで識別します（[06_widget.md](06_widget.md)）

### レスポンスの形

成功：

```json
{ "data": { ... }, "meta": { "next_cursor": "..." } }
```

失敗：

```json
{ "error": { "code": "validation_failed", "message": "入力内容を確認してください", "fields": { "one_fix": "20字以上で書いてください" } } }
```

| HTTP | code | 意味 |
| --- | --- | --- |
| 400 | `bad_request` | JSONが壊れているなど |
| 401 | `unauthenticated` | ログインしていない |
| 403 | `forbidden` | 権限がない |
| 403 | `csrf_failed` | CSRFトークンが合わない |
| 404 | `not_found` | ない、または見る権限がない |
| 409 | `conflict` | 二重登録など |
| 422 | `validation_failed` | 入力の検証に失敗。`fields`に項目ごとの理由 |
| 423 | `locked` | レビューが解放されていない |
| 429 | `rate_limited` | 回数制限。`Retry-After`ヘッダーを付ける |
| 500 | `server_error` | サーバー側のエラー。詳細はログにだけ出す |
| 503 | `ai_unavailable` | AI APIに届かない |

## 2. エンドポイント一覧

| メソッド | パス | 認証 | 説明 |
| --- | --- | --- | --- |
| POST | `/auth/register` | なし | 登録 |
| POST | `/auth/login` | なし | ログイン |
| GET | `/auth/providers` | なし | 使える外部ログイン（`{ "google": true, "github": false }`） |
| GET | `/auth/{google,github}/start` | 任意 | ブラウザで開くと、GoogleやGitHubの画面へ移る。`return_to`は自分のサイトの中のパス。ログイン中なら、今のアカウントにつなぐ |
| GET | `/auth/{google,github}/callback` | なし | 戻り先。終わったら画面へ移る（失敗は`/login?error=...`） |
| GET | `/auth/external/pending` | なし | 初めての人の、登録の前の確認に出す内容 |
| POST | `/auth/external/complete` | なし | 表示名を決めて登録する（`{ "display_name": "はな" }`） |
| GET | `/me/identities` | 要 | つないでいるGoogleとGitHub |
| POST | `/auth/logout` | 要 | ログアウト |
| GET | `/auth/me` | 任意 | 自分の情報とCSRFトークン |
| POST | `/auth/verify-email` | なし | メール確認 |
| POST | `/auth/password/forgot` | なし | 再設定メールを送る |
| POST | `/auth/password/reset` | なし | パスワードを再設定 |
| PATCH | `/me` | 要 | プロフィールの更新 |
| GET | `/tags` | なし | 技術タグ一覧 |
| GET | `/projects` | 任意 | 作品一覧 |
| POST | `/projects` | 要 | 作品の登録 |
| GET | `/projects/{slug}` | 任意 | 作品詳細 |
| PATCH | `/projects/{slug}` | 作者 | 作品の更新 |
| DELETE | `/projects/{slug}` | owner | 作品の削除（論理削除） |
| POST | `/projects/{slug}/images` | 作者 | スクリーンショットの追加 |
| DELETE | `/projects/{slug}/images/{id}` | 作者 | |
| POST | `/projects/{slug}/invites` | owner | メンバー招待 |
| POST | `/invites/{token}/accept` | 要 | 招待を受ける。招待したメールアドレスと同じアカウントだけが受けられる（違うときは404） |
| DELETE | `/projects/{slug}/members/{userId}` | owner | メンバーを外す |
| GET | `/projects/{slug}/widget` | 作者 | 埋め込みコードと接続状況 |
| PUT | `/projects/{slug}/origins` | 作者 | 許可するオリジンの設定 |
| POST | `/projects/{slug}/repo/sync` | 作者 | GitHubの情報をすぐ取り直す |
| GET | `/projects/{slug}/reviews` | 任意 | レビュー一覧（解放状態で中身が変わる） |
| POST | `/projects/{slug}/reviews` | 要 | レビュー下書きを作る |
| POST | `/projects/{slug}/review-sessions` | 要 | ウィジェットでレビューするための一時トークンを作る |
| GET | `/reviews/{id}` | 要 | レビュー1件 |
| PATCH | `/reviews/{id}` | 書いた人 | 下書きの保存、提出後24時間以内の編集 |
| POST | `/reviews/{id}/submit` | 書いた人 | 提出 |
| DELETE | `/reviews/{id}` | 書いた人 | 下書きの削除 |
| PUT | `/reviews/{id}/helpful` | 作者 | 「役に立った」を付ける |
| DELETE | `/reviews/{id}/helpful` | 作者 | 外す |
| PATCH | `/reviews/{id}/author-status` | 作者 | 対応状況 |
| POST | `/reviews/{id}/reports` | 要 | 通報 |
| GET | `/me/reviews` | 要 | 自分が書いたレビュー |
| GET | `/me/projects` | 要 | 自分の作品 |
| GET | `/me/unlock-status` | 要 | 作品ごとの解放状況 |
| GET | `/me/mcp-tokens` | 要 | 自分のClaudeからつなぐトークンの一覧 |
| POST | `/me/mcp-tokens` | 要 | トークンの発行（生の値はこのときだけ返す） |
| DELETE | `/me/mcp-tokens/{id}` | 要 | トークンの取り消し |
| GET | `/oauth/authorize` | 要 | 許可の画面に出す内容（つなぐアプリの名前、戻り先） |
| POST | `/oauth/authorize` | 要 | 許可する、断る（`{ "request": {...}, "allow": true }`）。戻るURLを`redirect_to`で返す |
| POST | `/oauth/register` | なし | つなぐアプリの登録（RFC 7591） |
| POST | `/oauth/token` | なし | コードやリフレッシュトークンをトークンに換える |
| GET | `/me/mcp-connections` | 要 | つないでいるアプリの一覧 |
| DELETE | `/me/mcp-connections/{id}` | 要 | つながりを切る |
| POST | `/mcp` | 個人用トークンかOAuth | MCP（[07_ai.md](07_ai.md)の9章）。Cookieは見ない |
| GET | `/recommendations/review-targets` | 要 | レビューを待っている作品 |
| GET | `/projects/{slug}/update-logs` | 任意 | 更新ログ一覧 |
| POST | `/projects/{slug}/update-logs` | 作者 | 更新ログの投稿 |
| GET | `/projects/{slug}/insights` | 作者 | 行動ログの集計 |
| POST | `/projects/{slug}/suggestions` | 作者 | AI改善提案を依頼 |
| GET | `/projects/{slug}/suggestions` | 作者 | 過去の改善提案 |
| GET | `/suggestions/{id}` | 作者 | 改善提案1件（状態の確認にも使う） |
| PATCH | `/suggestion-items/{id}` | 作者 | 採用・見送り |
| GET | `/notifications` | 要 | 通知一覧 |
| POST | `/notifications/read` | 要 | 既読にする |
| POST | `/widget/session` | widget | ウィジェットの開始 |
| POST | `/widget/events` | widget | 行動ログの送信 |
| POST | `/widget/pins` | widget | 付箋の追加 |
| DELETE | `/widget/pins/{id}` | widget | 付箋の削除 |
| POST | `/widget/pins/{id}/screenshot` | widget | 付箋のスクリーンショット |
| GET | `/admin/users` | 運営 | |
| PATCH | `/admin/users/{id}` | 運営 | 権限、所属の承認 |
| GET | `/admin/projects` | 運営 | |
| PATCH | `/admin/projects/{id}` | 運営 | 非公開化 |
| GET | `/admin/reports` | 運営 | 通報一覧 |
| PATCH | `/admin/reports/{id}` | 運営 | 対応 |
| GET | `/admin/dashboard` | 運営 | 継続率ダッシュボードのデータ |
| GET | `/admin/settings` | 運営 | |
| PATCH | `/admin/settings` | 運営 | |
| GET | `/admin/export/{table}` | 運営 | CSVの書き出し |
| GET | `/cron/run?key=...` | 鍵 | 定期処理（cronから呼ぶ） |

## 3. 主なエンドポイントの詳細

### POST /auth/register

```json
{ "email": "s2512345@stu.example.ac.jp", "password": "********", "display_name": "まお" }
```

- `email`：形式チェック、小文字化、既存と重複したら409
- `password`：10文字以上、よく使われるパスワード一覧に入っていないこと
- `display_name`：1〜50文字
- 大学のドメイン（`config.php`の`campus_email_domains`）なら`affiliation=campus`、それ以外は`pending`
- 成功：201。確認メールを送り、ログイン状態にする

### GET /projects

クエリ：

| 名前 | 値 | 説明 |
| --- | --- | --- |
| `sort` | `new`（既定）、`needs_review`、`recently_updated` | |
| `tag` | タグのslug（複数可：`tag=react&tag=fastapi`、`tag=react,fastapi`） | 並べたタグをすべて含む作品だけを返す。10個まで |
| `origin` | `hackathon`など | |
| `q` | 文字列 | 作品名と概要の部分一致 |

レスポンス（1件分）：

```json
{
  "id": "12",
  "slug": "ofukuro-no-aji",
  "title": "おふくろの味",
  "summary": "家庭の味をレシピとして残すアプリ",
  "deploy_url": "https://ofukuro.vercel.app",
  "thumbnail_url": "/api/files/projects/12/1.jpg",
  "tags": [{ "slug": "react", "name": "React" }],
  "origin": { "type": "hackathon", "label": "第4回学内ハッカソン" },
  "review_count": 4,
  "last_activity_at": "2026-12-10T05:00:00.000Z",
  "widget_connected": true,
  "members": [{ "id": "3", "display_name": "まお" }]
}
```

`last_activity_at`は`last_commit_at`と`last_update_log_at`の新しいほうです。

### POST /projects

```json
{
  "title": "おふくろの味",
  "summary": "家庭の味をレシピとして残すアプリ",
  "description": "## 何ができるか\n...",
  "deploy_url": "https://ofukuro.vercel.app",
  "repo_url": "https://github.com/xxx/ofukuro",
  "tag_ids": ["1", "7"],
  "origin_type": "hackathon",
  "origin_label": "第4回学内ハッカソン",
  "visibility": "public"
}
```

- `preview_device`：`pc`か`mobile`（省略すると`pc`）。S-19のプレビューを最初にどちらの大きさで開くか。作品の情報と、`GET /reviews/{id}`の`project`にも返す
- `deploy_url`：`https://`で始まること。登録時に、そのオリジンを`project_origins`に自動で入れる。`PATCH`で変えたときは、前の`deploy_url`のオリジンを新しいものに入れ替える（手放したドメインから送られないように）
- 作品名からslugを作る。画面のパスと重なる`new`は使わず、後ろに文字を足す
- `repo_url`：`https://github.com/{owner}/{repo}`の形のみ。GitHub APIで公開かを確認し、非公開か見つからないなら422（`fields.repo_url = "公開リポジトリのみ登録できます"`）。GitHubにつながらないときは登録を止めない
- 成功：201。`slug`と`widget_key`を含めて返す

### GET /projects/{slug}/reviews

作者が呼んだ場合、解放状態によって中身が変わります。

```json
{
  "data": [
    {
      "id": "88",
      "locked": false,
      "reviewer": { "id": "5", "display_name": "けん" },
      "submitted_at": "2026-12-12T03:00:00.000Z",
      "one_fix": "登録ボタンを押したあと何も表示されず、登録できたのか分からなかった",
      "stuck_point": "...",
      "good_point": "...",
      "free_text": "...",
      "category": "usability",
      "device_type": "mobile",
      "pins": [
        { "id": "301", "page_path": "/register", "comment": "ここを押しても反応がない", "screenshot_url": "...", "page_x": 120, "page_y": 640, "viewport_w": 390, "viewport_h": 844 }
      ],
      "helpful": true,
      "author_status": "planned",
      "behavior": { "reached_pages": ["/", "/register"], "duration_sec": 312 }
    },
    {
      "id": "91",
      "locked": true,
      "submitted_at": "2026-12-13T08:00:00.000Z",
      "size": "medium",
      "pin_count": 2
    }
  ],
  "meta": {
    "unlock": { "mode": "one_for_one", "locked_count": 1, "available_credits": 0, "next_action": "他の作品に1件レビューを書くと、もう1件読めます" }
  }
}
```

未解放のレビューには、本文を1字も入れません。`size`は本文4項目の合計の長さの目安（80字未満が`short`、240字未満が`medium`、それ以上が`long`）で、画面はこれでモザイクの行数を決めます。CSSでぼかしても、送った文字は開発者ツールで読めてしまうためです。

作者以外が呼んだ場合は、レビューの件数と`good_point`の冒頭だけを返します（作品を見に来た人が中身を全部読めると、書かずに読めてしまうため）。

### POST /projects/{slug}/review-sessions

ウィジェットでレビューを始めるときに呼びます。

- 下書きレビュー（`status=draft`、`via_widget=1`）がなければ作る
- 32バイトの乱数トークンを作り、SHA-256を`review_sessions`に保存する
- 返す`open_url`は`deploy_url`に`fbp_t=<トークン>`を足したもの

```json
{ "data": { "review_id": "120", "open_url": "https://ofukuro.vercel.app/?fbp_t=Zx...", "expires_at": "..." } }
```

### POST /reviews/{id}/reports

```json
{ "reason": "abuse", "detail": "言葉がきつい" }
```

- `reason`：`abuse`（悪口・攻撃）、`spam`、`personal_info`（個人情報）、`other`。`detail`は500字まで
- 通報できるのは、そのレビューの本文を読める人（その作品の作者で解放済み、または運営）だけ。読めないレビューは中身を判断できないので404。自分のレビューは403
- 同じ人が同じレビューを、運営の対応前にもう一度通報したら409
- 運営全員に`admin.report`を通知する（メールあり）

### GET /admin/reports、PATCH /admin/reports/{id}、PATCH /admin/reviews/{id}

- `GET /admin/reports?status=open`（既定）または`resolved`。通報と、レビューの本文（匿名でも書いた人の名前を含む）を返す
- `PATCH /admin/reports/{id}`：`{ "resolution": "hidden" }`でレビューを非表示、`"kept"`でそのまま残す。そのレビューへの未対応の通報をまとめて閉じる。対応済みの通報には409を返す（あとから状態を変えるときは`PATCH /admin/reviews/{id}`）
- `PATCH /admin/reviews/{id}`：`{ "status": "submitted" }`で非表示を戻す、`"hidden"`で通報なしに非表示にする
- 非表示のレビューは作者の一覧に出ず、クレジットにも数えない。`projects.review_count`も1減らす（戻すと1増やす）。すでに解放されたものは解放のまま（[08_business_rules.md](08_business_rules.md)の1.6）
- 運営の操作は`audit_logs`に残す

### POST /reviews/{id}/submit

- `one_fix`が20字以上、`stuck_point`と`good_point`のどちらかが1字以上
- 自分の作品ならエラー（403）
- 提出すると、次を1つのトランザクションで行います
  1. `status=submitted`、`submitted_at`、`editable_until`を入れる
  2. 同じ作品への提出済みレビューがなければ`counts_for_credit=1`
  3. レビュアーが作者になっている作品の解放を更新する（[08_business_rules.md](08_business_rules.md)）
  4. レビューされた作品の作者全員に`review.received`の通知
  5. `projects.review_count`を1増やす
- 提出後、AIでの分類（`category`）は非同期で行います（失敗しても提出は成功のまま）

### POST /reviews/{id}/pins、DELETE /reviews/{id}/pins/{pinId}

S-19のプレビューの上に付箋を貼る、外す（[06_widget.md](06_widget.md)の10章）。ログインした本人の下書きだけ。ほかの人のレビューは404、提出済みは409。

```json
{ "comment": "保存ボタンが見つからない", "page_path": "/recipes/new", "xy": [120, 80], "viewport": [1024, 640] }
```

- `comment`は1〜500字（`limits.pin_comment_max`）、1つのレビューの付箋はウィジェットのものと合わせて30枚まで（`limits.pins_per_review`）
- `page_path`は`/`で始まるパス（空なら`/`）。`//`で始まるもの、空白や制御文字を含むものは422。クエリとハッシュは捨てる
- `xy`は枠の中の位置（0以上）、`viewport`はそのときの枠の大きさ（1以上）。どちらも数の2つ組
- `page_url`はデプロイ先のオリジンと`page_path`をつないで保存する
- 成功：201と`{ "id": "301" }`。外すのは204。外せるのはどちらの付箋でも本人の下書きのものだけ
- `GET /reviews/{id}`と作者向けの付箋には`source`、`xy`、`viewport`も返す

### POST /projects/{slug}/update-logs

```json
{ "title": "登録後に完了メッセージを出すようにした", "body": "...", "change_url": "https://github.com/xxx/ofukuro/pull/12", "review_ids": ["88"] }
```

- `review_ids`はその作品のレビューで、作者が読めるものに限る
- 投稿すると、該当レビューの`author_status`を`done`にし、レビューを書いた人に`update_log.published`を通知する
- `title`は1〜100字、`body`は1〜5000字（`config.php`の`limits.update_log_body_max`）、`change_url`は`https://`で始まるURL
- 作品の`last_update_log_at`を更新する（作品一覧の「最近更新された」と、継続の指標に使う）
- 成功：201と`{ "id": "15", "notified_reviewers": 2 }`。通知は、同じ人のレビューが複数選ばれても1人1件

### PUT・DELETE /reviews/{id}/helpful、PATCH /reviews/{id}/author-status

- 作者（作品のメンバー）が、読める（解放済みの）レビューにだけ付けられる。読めないものは404
- 「役に立った」は、初めて付けたときだけ、書いた人に`review.helpful`を通知する（メールなし）
- `author_status`は`none`・`planned`・`done`・`wontfix`

### GET /me/reviews

自分が書いたレビュー（新しい順）と、実績を返します（S-12「あなたのレビューで直った作品」）。

```json
{
  "data": [{ "id": "88", "project": { "slug": "ofukuro-no-aji", "title": "おふくろの味" }, "submitted_at": "...", "status": "submitted", "author_status": "done", "helpful_count": 1, "led_to_update": true }],
  "meta": { "written": 5, "helpful": 2, "led_to_update": 1, "improved_projects": 1 }
}
```

### POST /projects/{slug}/suggestions

- 1作品1日3回まで（429）
- 解放済みのレビューが0件なら422（`"解放済みのレビューがありません"`）
- レスポンス：202と`{ "id": "45", "status": "queued" }`。画面は`GET /suggestions/45`を3秒おきに呼んで、`done`か`failed`になるまで待つ

### GET /projects/{slug}/insights

```json
{
  "data": {
    "period": { "from": "2026-12-01", "to": "2026-12-14" },
    "sessions": 132,
    "reviewer_sessions": 9,
    "pages": [
      { "path": "/", "sessions": 132, "avg_duration_sec": 21, "avg_scroll_depth": 48, "exit_rate": 0.41 },
      { "path": "/register", "sessions": 54, "avg_duration_sec": 63, "avg_scroll_depth": 80, "exit_rate": 0.62 }
    ],
    "funnel": [ { "path": "/", "sessions": 132 }, { "path": "/register", "sessions": 54 }, { "path": "/home", "sessions": 20 } ],
    "heatmap": { "path": "/register", "device": "mobile", "cells": [[0,0,1], [5,12,30]] }
  }
}
```

`funnel`の順番は、作者が作品の設定で「主な画面の順番」を登録していればその順、なければセッション数の多い順です。

## 4. ウィジェット用エンドポイント

詳しくは[06_widget.md](06_widget.md)。共通の決まりは次のとおりです。

- すべて`Origin`ヘッダーを見て、`project_origins`に登録されたオリジンにだけ`Access-Control-Allow-Origin`を返す
- Cookieは使わない（`credentials: "omit"`）。プリフライト（OPTIONS）に応答する
- `widget_key`はリクエストボディに入れる
- レビュー中の呼び出しは、`Authorization: Bearer <レビュー用トークン>`を付ける
- 受け付けは1オリジンにつき毎分120リクエストまで

### GET・PATCH /projects/{slug}/widget、PUT /projects/{slug}/origins、POST /projects/{slug}/widget-key

S-07（ウィジェットの設定）で使います。作品のメンバーだけ。

```json
{ "data": { "widget_key": "c0a8...", "embed_code": "<script async src=\"https://<platform>/widget.js\" data-fbp-key=\"c0a8...\"></script>", "connected": true, "connected_at": "...", "last_received_at": "...", "origins": ["https://ofukuro.vercel.app", "http://localhost:5173"], "tracking_enabled": true } }
```

- `PUT /projects/{slug}/origins`：`{ "origins": [...] }`で、許可するオリジンをまるごと置き換える。`https://`とホスト（とポート）だけ。`http://`は`localhost`と`127.0.0.1`だけ（テスト用）。パス、クエリ、ユーザー名、`*`は使えない。1〜10個
- `PATCH /projects/{slug}/widget`：`{ "tracking_enabled": false }`で行動ログを取らない
- `POST /projects/{slug}/widget-key`：鍵を作り直す。古い鍵からの送信はすぐ受け付けなくなるので、作者は埋め込みコードを書き換えてデプロイし直す
- `/widget/*`と`/mcp`は、本文が64KBを超えたら413。64KBの次の1バイトまでしか読まないので、大きな本文でもメモリを使わない（画像は`multipart`で1MBまで）

### POST /widget/session

```json
{ "widget_key": "c0a8...", "review_token": "Zx...", "session_uid": "7f1c...", "page_path": "/", "viewport": [390, 844], "device_type": "mobile", "consent": "granted" }
```

レスポンス：

```json
{ "data": { "tracking": true, "review": { "id": "120", "project_title": "おふくろの味", "pin_count": 0, "return_url": "https://<platform>/reviews/120/edit" } } }
```

レビュー用トークンがない、または期限切れなら`review`は`null`で、バーは出しません。

### POST /widget/events

```json
{
  "widget_key": "c0a8...",
  "review_token": "Zx...",
  "session_uid": "7f1c...",
  "viewport": [390, 844],
  "device_type": "mobile",
  "events": [
    { "t": "pageview", "path": "/register", "at": 1797303600123 },
    { "t": "click", "path": "/register", "sel": "form > button.primary", "x": 0.512, "y": 0.874, "at": 1797303605456 },
    { "t": "scroll", "path": "/register", "depth": 75, "at": 1797303607000 },
    { "t": "leave", "path": "/register", "dur": 63000, "at": 1797303666123 }
  ]
}
```

- 1リクエスト最大50件。それを超える分は捨てる
- `at`が現在時刻から24時間以上ずれていたら捨てる
- 応答は204。DBへの書き込みは1回のまとめたINSERTにする
- ページを離れるときは`navigator.sendBeacon`で`text/plain`として送る（プリフライトを避けるため）。サーバーは`Content-Type`によらず本文をJSONとして読む
- `review_token`が有効なら、そのセッションをレビューと結びつける（作者がレビューを読むときの`behavior`になる）
- パスにクエリやハッシュが付いていたら落とす。種類が違うもの、`scroll`の深さが25・50・75・100以外のものは捨てる
- 作品の`tracking_enabled`が0なら、何も保存せず204を返す

### POST /widget/pins

```json
{
  "widget_key": "c0a8...",
  "review_id": "120",
  "page_url": "https://ofukuro.vercel.app/register",
  "selector": "form > button.primary",
  "el_ratio": [0.4, 0.6],
  "page_xy": [120, 640],
  "viewport": [390, 844],
  "scroll_xy": [0, 300],
  "comment": "ここを押しても反応がない"
}
```

レスポンス：201と`{ "id": "301" }`。スクリーンショットは`POST /widget/pins/301/screenshot`に`multipart/form-data`（`image/jpeg`、1MB以下）で別に送ります。フォームには`widget_key`と`review_token`も入れます。

- `review_token`は、`POST /projects/{slug}/review-sessions`で出したトークン。ウィジェットからの呼び出しは、すべてこれと`widget_key`とOriginで確かめます
- `scroll_xy`は貼ったときのスクロール位置。スクリーンショット（見えている範囲）の上に付箋の丸を重ねるのに使います
- `/widget/*`は、作品に登録されたオリジンにだけCORSのヘッダーを返します。エラーのときも付けるので、ウィジェットは理由を読めます
- 付箋の画像は`GET /api/files/pins/{id}.jpg`で返します。見られるのは、書いた本人と、そのレビューが解放されている作品の作者だけです
