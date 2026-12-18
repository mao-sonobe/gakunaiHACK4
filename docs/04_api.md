# 04. API仕様

## 1. 共通ルール

- ベースURL：`https://<platform>/<設置パス>/api`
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
{ "error": { "code": "validation_failed", "message": "入力内容を確認してください", "fields": { "pins": "付箋を1枚以上貼ってから送ってください" } } }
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
| POST | `/me/email` | 要 | メールアドレスの変更を頼む。新しいアドレスに確認のメールを送る |
| POST | `/email-change/confirm` | 要 | 確認のトークンでメールアドレスを変える |
| POST | `/me/password` | 要 | パスワードを変える（まだ決めていない人は決める） |
| POST | `/me/avatar` | 要 | プロフィール画像を変える |
| DELETE | `/me/avatar` | 要 | プロフィール画像を外す |
| GET | `/files/avatars/{userId}.jpg` | なし | プロフィール画像 |
| GET | `/tags` | なし | 技術タグ一覧 |
| GET | `/projects` | 任意 | 作品一覧 |
| POST | `/projects` | 要 | 作品の登録 |
| GET | `/projects/{slug}` | 任意 | 作品詳細 |
| PATCH | `/projects/{slug}` | 作者 | 作品の更新 |
| DELETE | `/projects/{slug}` | owner | 作品の削除（論理削除） |
| POST | `/projects/{slug}/images` | 作者 | スクリーンショットの追加 |
| DELETE | `/projects/{slug}/images/{id}` | 作者 | |
| POST | `/projects/{slug}/invites` | owner | メンバー招待 |
| GET | `/projects/{slug}/invites` | owner | 招待中（まだ受けていない、期限内）の一覧 |
| DELETE | `/projects/{slug}/invites/{id}` | owner | 招待の取り消し |
| GET | `/invites/{token}` | 任意 | S-20に出す招待の中身（作品名、招待した人、状態） |
| POST | `/invites/{token}/accept` | 要 | 招待を受ける。招待したメールアドレスと同じアカウントだけが受けられる（違うときは404） |
| DELETE | `/projects/{slug}/members/me` | 作者 | 自分でチームから抜ける。最後のownerは抜けられない（409） |
| DELETE | `/projects/{slug}/members/{userId}` | owner | メンバーを外す |
| GET | `/projects/{slug}/widget` | 作者 | 埋め込みコードと接続状況 |
| PUT | `/projects/{slug}/origins` | 作者 | 許可するオリジンの設定 |
| POST | `/projects/{slug}/repo/sync` | 作者 | GitHubの情報をすぐ取り直す |
| GET | `/projects/{slug}/reviews` | 任意 | レビュー一覧（解放状態で中身が変わる） |
| POST | `/projects/{slug}/reviews` | 要 | レビュー下書きを作る |
| POST | `/projects/{slug}/review-sessions` | 要 | ウィジェットでレビューするための一時トークンを作る |
| GET | `/reviews/{id}` | 要 | レビュー1件 |
| POST | `/reviews/{id}/pins` | 書いた人 | 枠の中に出した作品に、上から付箋を貼る |
| PUT | `/reviews/{id}/pins/order` | 書いた人 | 付箋を並べ替える（`{"ids": ["8", "7"]}`。提出前だけ。いまある付箋と合わなければ409） |
| PATCH | `/reviews/{id}/pins/{pinId}` | 書いた人 | 付箋の文を直す（`{"comment": "..."}`。提出前だけ。場所と写真は変えない。長さの上限は付箋を貼るときと同じ） |
| DELETE | `/reviews/{id}/pins/{pinId}` | 書いた人 | 付箋をはがす（提出前だけ） |
| POST | `/reviews/{id}/pins/{pinId}/screenshot` | 書いた人 | 付箋の写真を送る（multipartの`image`、JPEG、1MB以下） |
| PATCH | `/reviews/{id}` | 書いた人 | 下書きの保存、提出後24時間以内の編集 |
| POST | `/reviews/{id}/submit` | 書いた人 | 提出 |
| DELETE | `/reviews/{id}` | 書いた人 | 下書きの削除 |
| PUT | `/reviews/{id}/helpful` | 作者 | 「役に立った」を付ける |
| DELETE | `/reviews/{id}/helpful` | 作者 | 外す |
| PATCH | `/reviews/{id}/author-status` | 作者 | 対応状況 |
| PUT | `/pins/{id}/fixed` | 作者 | 付箋に「直した」の印を付ける |
| DELETE | `/pins/{id}/fixed` | 作者 | 外す |
| GET | `/projects/{slug}/improvement-chats` | 作者 | 付箋についてAIと話したやり取りの記録 |
| DELETE | `/improvement-chats/{id}` | 作者 | 会話の記録を消す |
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
| POST | `/me/campus-verification` | 要 | 大学のアドレスに確認のメールを送る |
| POST | `/campus-verification/confirm` | 不要 | 確認のトークンで学内にする |
| GET | `/me/alumni-application` | 要 | 自分のOB・OGの申請（なければ`null`） |
| POST | `/me/alumni-application` | 要 | OB・OGとして申請する |
| GET | `/me/mcp-connections` | 要 | つないでいるアプリの一覧 |
| DELETE | `/me/mcp-connections/{id}` | 要 | つながりを切る |
| POST | `/mcp` | 個人用トークンかOAuth | MCP（[07_ai.md](07_ai.md)の9章）。Cookieは見ない |
| GET | `/recommendations/review-targets` | 要 | レビューを待っている作品 |
| POST | `/recommendations/{id}/click` | 要 | おすすめを押したことを記録 |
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
| DELETE | `/admin/users/{id}` | 運営 | ユーザーを消す（論理削除） |
| GET | `/admin/alumni-applications` | 運営 | OB・OGの申請の一覧（`?status=pending`） |
| POST | `/admin/alumni-applications/{id}/approve` | 運営 | 承認してOB・OGにする |
| POST | `/admin/alumni-applications/{id}/reject` | 運営 | 断る（`{ "reason": "..." }`） |
| GET | `/admin/projects` | 運営 | |
| PATCH | `/admin/projects/{id}` | 運営 | 非公開化 |
| DELETE | `/admin/projects/{id}` | 運営 | 作品を消す（論理削除） |
| GET | `/admin/reports` | 運営 | 通報一覧 |
| PATCH | `/admin/reports/{id}` | 運営 | 対応 |
| GET | `/admin/dashboard` | 運営 | 継続率ダッシュボードのデータ |
| GET | `/admin/settings` | 運営 | |
| PATCH | `/admin/settings` | 運営 | |
| GET | `/admin/export/{table}` | 運営 | CSVの書き出し |
| POST | `/cron/run` | 鍵 | 定期処理（共用サーバーに移したときに、外から呼ぶ）。鍵は`Authorization: Bearer`で送る（URLに入れるとアクセスログに残るため） |

## 3. 主なエンドポイントの詳細

### POST /auth/register

```json
{ "email": "s2512345@stu.example.ac.jp", "password": "********", "display_name": "まお", "status": "student" }
```

- `email`：形式チェック、小文字化、既存と重複したら409
- `password`：10文字以上、よく使われるパスワード一覧に入っていないこと
- `display_name`：1〜50文字
- `status`：`student`（在学中）か`alumni`（卒業した）。省略したら`student`
- `student`：大学のドメイン（`config.php`の`campus_email_domains`）でなければ422（`fields.email`）。`affiliation=pending`で作り、そのアドレスに学内の確認のメールを送る。リンクを開いたら`campus`になる
- `alumni`：`alumni_name`（1〜50字）と`graduation_year`も要る。`affiliation=pending`で作り、OB・OGの申請も一緒に作る
- 成功：201。ログイン状態にする。返すユーザーに`campus_verification_sent_to`（在学中）か`alumni_application`（卒業した）を付ける
- Google・GitHubで初めて入った人（S-04b、`POST /auth/external/complete`）も、同じ`status`と欄を受け取る

### POST /auth/password/forgot、POST /auth/password/reset

S-05の画面が使う形です。

- `POST /auth/password/forgot`：`{ "email": "..." }`。登録がなくても、GoogleやGitHubだけで登録した人でも、同じ200を返す（登録があるかを外に知らせない）。登録があれば、`/password/reset?token=<トークン>`へのリンクをメールで送る。トークンは1時間使える（[09_security_privacy.md](09_security_privacy.md)）。同じアドレスへは1時間に3回まで（登録の有無に関係なく数える。超えたら429）。回数と期限は`config.php`の`limits.password_reset_*`から読む。メールの形でないときだけ422、`fields.email`
- `POST /auth/password/reset`：`{ "token": "...", "password": "..." }`
  - 成功：200。トークンを使用済みにし（その人に前に送ったリンクも使えなくする）、その人のほかのログイン中のセッションとMCPのトークンを切る。ログインはさせない（画面がログインへ案内する）
  - パスワードが規則に合わない：422、`fields.password`
  - トークンが見つからない、期限切れ、使用済み：422、`fields.token`（画面は「メールを送り直す」を出す）

### アカウント情報（POST /me/email、POST /email-change/confirm、POST /me/password、POST・DELETE /me/avatar）

S-22の画面が使う形です。表示名は今までどおり`PATCH /me`（`display_name`、1〜50字）で変えます。

`/auth/me`などで返す自分のユーザーには、`email`、`password_set`（自分でパスワードを決めたか）、`avatar_url`（なければ`null`）を付けます。ほかの人を返すところ（レビューを書いた人、チームのメンバーなど）には`avatar_url`だけを付け、メールアドレスは付けません。

**本人の確かめ直し**：メールアドレスとパスワードを変えるときは、`current_password`（今のパスワード）を送ってもらいます。パスワードを決めていない人（`password_set`が`false`）は、送らない代わりに、ログインしてから`config.php`の`limits.reauth_window_sec`（10分）以内であることを確かめます。過ぎていれば403（`reauth_required`）で、画面はもう一度ログインするよう案内します。今のパスワードが違うときは422（`fields.current_password`）で、ログインの失敗と同じ回数に数えます（[08_business_rules.md](08_business_rules.md)の5章）。

- `POST /me/email`：`{ "email": "...", "current_password": "..." }`
  - 成功：202。新しいアドレスに`/email-change/confirm?token=<トークン>`へのリンクを送る。トークンは1時間使える。`{ "data": { "email": "...", "expires_at": "..." } }`
  - メールの形でない、今と同じ：422、`fields.email`。ほかのアカウントが使っている：422、`fields.email`（「このメールアドレスはほかのアカウントで使われています」）
  - 1人1時間に3回まで（`limits.email_change_max`、`limits.email_change_window_sec`）。超えたら429
- `POST /email-change/confirm`：`{ "token": "..." }`。頼んだ本人がログインしているときだけ使える（ほかの人なら404）
  - 成功：200で自分のユーザー。前のアドレスに「メールアドレスが（新しいアドレスの一部を伏せたもの）に変わりました。心当たりがなければ運営に知らせてください」と送る
  - 期限切れ、使用済み：400（`invalid_token`）。その間にほかの人がそのアドレスで登録していたら409
- `POST /me/password`：`{ "current_password": "...", "password": "..." }`
  - 成功：200。`auth_version`を増やしてほかのログイン中のセッションとMCPのトークンを切り、今のセッションは作り直して続ける。`password_set`を`true`にする
  - 新しいパスワードが規則に合わない：422、`fields.password`（登録と同じ規則。`limits.password_min`以上で、よく使われるパスワードでない）
- `POST /me/avatar`：`multipart/form-data`の`image`。画面が正方形に切り抜き、256pxのJPEGに縮めてから送る
  - サーバーが受け取るのはJPEGかPNGで、`limits.avatar_upload_max_bytes`（1MB）まで。GDで読み直して256×256のJPEGで保存するので、元の画像のメタデータは残らない
  - 1人1時間に10回まで（`limits.avatar_per_hour`）。成功：200で`{ "data": { "avatar_url": "/api/files/avatars/12.jpg?v=1765950000" } }`
- `DELETE /me/avatar`：画像を消して`avatar_path`を空にする。204
- `GET /files/avatars/{userId}.jpg`：だれでも開ける（レビューを書いた人の丸として、ログインしていない人にも出すため）。退会した人と画像のない人は404

### GET /projects

クエリ：

| 名前 | 値 | 説明 |
| --- | --- | --- |
| `sort` | `new`（既定）、`needs_review`、`recently_updated`、`recommended` | `recommended`は、レビューがない作品、レビューをもとに直している作品、ほかの作品の順。同じ組の中は最近動いた順 |
| `user` | ユーザーのID | その人がメンバーの作品だけ |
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
  "thumbnail_url": "/api/files/projects/12.jpg?v=1765950000",
  "tags": [{ "slug": "react", "name": "React" }],
  "origin": { "type": "hackathon", "label": "第4回学内ハッカソン" },
  "review_count": 4,
  "last_activity_at": "2026-12-10T05:00:00.000Z",
  "widget_connected": true,
  "members": [{ "id": "3", "display_name": "まお", "role": "owner" }],
  "reason": "improving"
}
```

`last_activity_at`は`last_commit_at`と`last_update_log_at`の新しいほうです。

`reason`はおすすめの理由です。レビューが0件なら`no_reviews`、作者がレビューに「対応する」「対応した」を付けたか、レビューを更新ログに結び付けていれば`improving`、どちらでもなければ`null`です。

### GET /users

作品一覧の検索で出すアカウントの候補です。ログインしていなくても使えます。

| 名前 | 値 | 説明 |
| --- | --- | --- |
| `q` | 文字列（1文字以上） | 表示名の部分一致 |

公開の作品がある人だけを、作品の多い順に最大5人返します（カードに名前が出ている人と同じ範囲）。

```json
{ "data": [{ "id": "3", "display_name": "まお", "project_count": 2 }] }
```

### GET /me/supported-projects

自分がレビューを送った公開の作品を、送った日が新しい順に返します（S-21）。1件の形は`GET /projects`と同じです。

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

- `deploy_url`：`https://`で始まること。登録時に、そのオリジンを`project_origins`に自動で入れる。`PATCH`で変えたときは、前の`deploy_url`のオリジンを新しいものに入れ替える（手放したドメインから送られないように）
- 作品名からslugを作る。画面のパスと重なる`new`は使わず、後ろに文字を足す
- `repo_url`：任意。`https://github.com/{owner}/{repo}`の形のみ。GitHub APIで公開かを確認し、非公開か見つからないなら422（`fields.repo_url = "公開リポジトリのみ登録できます"`）。GitHubにつながらないときは登録を止めない
- 成功：201。`slug`と`widget_key`を含めて返す

### チームの招待（POST・GET /projects/{slug}/invites、GET /invites/{token}）

チームのメンバーは、ownerがメールアドレスで招待します。招待を受けた人は、届いたレビューを解放のルールどおりに読めるようになります。決まりは[08_business_rules.md](08_business_rules.md)の3.1にあります。

`POST /projects/{slug}/invites`

```json
{ "email": "hanako@example.ac.jp" }
```

- 成功：201。`{ "id": "5", "email": "hanako@example.ac.jp", "expires_at": "2026-12-25T03:00:00.000Z" }`
- すでにメンバーなら409（`この人はすでにメンバーです`）
- メンバーと招待中を合わせて`limits.max_members`（6人）に達していたら409（`チームは6人までです`）
- 同じメールアドレスへの招待中のものがあれば、それを消してから作り直す（前のURLは使えなくなる）
- 招待のURLはメールにだけ入れる（生のトークンをDBや通知に残さない。[03_database.md](03_database.md)の3.4）。そのため通知の一覧には出さず、メールは`notify_email`に関係なく送る
- 1人1日`limits.invites_per_day`通まで（429）

`GET /projects/{slug}/invites`：招待中の一覧。受けたもの、期限切れのものは返さない。`meta.max_members`は人数の上限で、画面はメンバーと招待中の数を引いて、あと何人招待できるかを出す。

```json
{
  "data": [{ "id": "5", "email": "hanako@example.ac.jp", "invited_by": { "id": "3", "display_name": "まお" }, "expires_at": "2026-12-25T03:00:00.000Z" }],
  "meta": { "max_members": 6 }
}
```

`DELETE /projects/{slug}/invites/{id}`：招待の行を消す。204。ないか、この作品の招待でなければ404。

`GET /invites/{token}`：ログインしていなくても読める。招待先のメールアドレスは返さない（URLを見ただけの人に知られないように）。

```json
{
  "data": {
    "status": "usable",
    "project": { "slug": "ofukuro-no-aji", "title": "おふくろの味" },
    "invited_by": { "display_name": "まお" },
    "expires_at": "2026-12-25T03:00:00.000Z",
    "matches_you": true
  }
}
```

- `status`：`usable`（受けられる）、`expired`（期限切れ）、`accepted`（受け取り済み）。`expired`と`accepted`のときは`project`と`invited_by`を返さない
- `matches_you`：ログインしている人のメールアドレスが招待先と同じなら`true`、違えば`false`、ログインしていなければ`null`
- トークンの形が違う、見つからない、作品が削除済みのときは404

`POST /invites/{token}/accept`：成功は200で`{ "slug": "ofukuro-no-aji" }`。画面はS-08へ進む。

`GET /projects`と`GET /projects/{slug}`の`members`には、`role`（`owner`、`member`）も入れる。ownerが先に並ぶ。

```json
"members": [{ "id": "3", "display_name": "まお", "role": "owner" }]
```

### サムネイル（POST /projects/{slug}/thumbnail、POST・DELETE /projects/{slug}/thumbnail/image）

作品のサムネイルは、作者が選んだ画像をいちばん優先し、選んでいなければ自動で取ります。どれもなければ`thumbnail_url`は`null`で、画面は色を付けた絵を出します。3つとも作品のメンバーだけが呼べます（ほかの人は404）。どれも`{ "data": { "thumbnail_url": "/api/files/projects/12.jpg?v=1765950000", "source": "readme" } }`の形で返します。

- `POST /projects/{slug}/thumbnail/image`：作者が画像を選ぶ（`multipart/form-data`の`image`）。画面が幅1280pxまでのJPEGに縮めてから送ります。サーバーが受け取るのはJPEGかPNGで、`limits.thumbnail_upload_max_bytes`（2MB）までです。`source`は`upload`になり、自動では上書きしない
- `DELETE /projects/{slug}/thumbnail/image`：選んだ画像を外し、その場で自動で取り直す
- `POST /projects/{slug}/thumbnail`：自動で取り直す。作者が画像を選んでいるときは何もせず、いまのサムネイルを返す

自動で取るときは、次の順に探し、最初に見つかったものを使います。

1. `og`：デプロイ先のページの`og:image`（なければ`twitter:image`）
2. `github`：GitHubのリポジトリのページの`og:image`。GitHubが自動で作るカード（`opengraph.githubassets.com`）は使わず、作者がSocial previewに設定した画像だけを使う
3. `readme`：READMEの最初の画像。バッジ（`shields.io`など）とSVGは飛ばす

- 外への問い合わせは`https://`だけです。名前を引いた先が学内や手元のアドレス（プライベート、予約済みのIP）なら問い合わせません。リダイレクトは3回までたどり、そのたびに同じことを確かめます。1回5秒で打ち切ります（SSRFを防ぐため）
- 自動で取る画像はJPEG、PNG、GIF（サーバーのGDが読めればWebPも）で、`limits.thumbnail_fetch_max_bytes`（5MB）までです。縦横の画素数は`limits.screenshot_max_pixels`まで、幅200px、高さ100pxより小さい画像（アイコンなど）は使いません。どの画像もGDで読み直して幅736px（`limits.thumbnail_width`）に縮め、JPEGで保存するので、元の画像のメタデータは残りません
- 自動で取り直すのは、作品ごとに1時間に10回（`limits.thumbnail_refresh_per_hour`）までです
- 作品を登録したときと、デプロイ先URLかGitHubリポジトリを変えたときは、定期処理（[02_architecture.md](02_architecture.md)の5.3）が1分ほどで取ります
- 保存した画像は`GET /api/files/projects/{id}.jpg`で返します。公開の作品はだれでも、非公開の作品はメンバーだけが開けます

### GET /projects/{slug}/frame-check

作品をプラットフォームの枠（iframe）に出せるかを返します。ログインが要ります。S-19を始めるボタン（S-01、S-02）が、押される前に呼んでおきます。

```json
{ "data": { "frameable": true } }
```

- サーバーが作品のURLに`HEAD`で問い合わせ、`Content-Security-Policy`の`frame-ancestors`と`X-Frame-Options`を見ます。`frame-ancestors`があればそちらを優先します
- `https://`でない作品は`false`です。問い合わせに失敗したら`null`（分からない）を返し、画面は枠に出してみます
- 問い合わせは`https://`だけ、リダイレクトはたどらず、3秒で打ち切ります。名前を引いた先が学内や手元のアドレス（プライベート、予約済みのIP）なら問い合わせません（SSRFを防ぐため）

### GET /projects/{slug}/reviews

呼んだ人によって中身が変わります（[08_business_rules.md](08_business_rules.md)の1.6）。

- 作品のメンバー：下のとおり、解放状態によって中身が変わります
- メンバー以外（ログインしていない人も含む）：作品ページの「みんなのレビュー」。作者がすでに読めるレビューと、呼んだ人が自分で書いたレビューを新しい順に、`id`、`reviewer`（匿名なら`{ "id": null, "display_name": "匿名" }`）、`mine`（自分のレビューか）、`submitted_at`、`device_type`、`one_fix`、`stuck_point`、`good_point`、`free_text`、`pins`で返します。`meta.count`は届いたレビューの数、`meta.locked_count`はそのうち作者がまだ読めないため中身を返さなかった数です。返したレビューの付箋の写真（`GET /api/files/pins/{pin_id}.jpg`）は、ログインしていなくても開けます。作者がまだ読めないレビューは、だれにも中身を返しません（作者がログアウトや別のアカウントで、書かずに読めないようにするため）

作者が呼んだ場合は、次のようになります。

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
      "target_page": null,
      "category": "usability",
      "device_type": "mobile",
      "pins": [
        { "id": "301", "page_path": "/register", "comment": "ここを押しても反応がない", "screenshot_url": "...", "page_x": 120, "page_y": 640, "viewport_w": 390, "viewport_h": 844, "fixed": false }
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
    "unlock": { "mode": "one_for_one", "locked_count": 1, "available_credits": 0, "next_action": "まだレビューしていない作品に1件書くと、古い順にもう1件読めます" }
  }
}
```

付箋の写真をAIが読み取っていれば（[07_ai.md](07_ai.md)の10章）、その付箋に`insight`を入れます。読み取っていない付箋、読み取りが終わっていない付箋、失敗した付箋は`insight: null`です。

```json
{ "id": "302", "page_path": "/", "comment": "押せる場所が分からない", "screenshot_url": "...", "page_x": 540, "page_y": 1210, "viewport_w": 1080, "viewport_h": 2340, "fixed": false,
  "insight": { "screen": "ログイン画面", "screen_key": "ログイン画面", "element": "ログインボタン", "element_key": "ログインボタン", "request": "ボタンを大きくしてほしい", "category": "usability", "confidence": "high" } }
```

`insight`は作者向けにだけ、`ReviewPresenter`の中で解放されたレビューの付箋にだけ入れます。メンバー以外が呼んだときと、書いた本人（`GET /reviews/{id}`）には入れません。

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

### GET /reviews/{id}

書いた本人だけが見られます。レビューの中身と付箋のほかに、画面の案内に使う`rules`（`edit_hours`は提出してから直せる時間、`shot_max_width`と`shot_max_bytes`は付箋の写真の幅と大きさの上限で、`config.php`の`limits.screenshot_max_width`、`limits.screenshot_max_bytes`）を返します。

### POST /reviews/{id}/pins

スクリプトを入れていない作品に、上から付箋を貼るときに呼びます（`docs/06_widget.md`の1.1）。提出する前の、自分のレビューだけに使えます。提出したあとは409を返します。

```json
{ "comment": "文字が小さい", "page_xy": [120, 80], "viewport": [390, 700] }
```

`page_xy`は枠の左上からの位置、`viewport`は枠の大きさ（どちらもpx）です。枠に出せない作品で、レビュアーが選んだ写真の上に貼るときは、`page_xy`は写真の左上からの位置、`viewport`は送る写真の大きさにし、写真は続けて`POST /reviews/{id}/pins/{pinId}/screenshot`で送ります（[05_screens.md](05_screens.md)のS-19。APIは同じで、項目は増やしません）。枠の中やほかのタブの画面のURLは読めないので、`page_path`は任意です。いまのプラットフォームの画面は送らず、登録してある作品のURLになります。`/`で始まるパスだけを受け付け、クエリとハッシュは捨てて、登録してある作品のホストにつなぎます。`//`で始まるもの、空白や改行を含むもの、500字を超えるものは422（`page_path`）です。書かれていなければ、登録してある作品のURLにします。ほかのサイトのURLは送られても使いません。コメントの長さと枚数の上限は、`POST /widget/pins`と同じです。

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

- 付箋が1枚以上あること。なければ422（`fields.pins`）。文章の欄（`one_fix`など）は求めない（[08_business_rules.md](08_business_rules.md)の1.1）
- 自分の作品ならエラー（403）
- 提出すると、次を1つのトランザクションで行います
  1. `status=submitted`、`submitted_at`、`editable_until`を入れる
  2. 同じ作品への提出済みレビューがなければ`counts_for_credit=1`
  3. レビュアーが作者になっている作品の解放を更新する（[08_business_rules.md](08_business_rules.md)）
  4. レビューされた作品の作者全員に`review.received`の通知
  5. `projects.review_count`を1増やす
- 提出後、AIでの分類（`category`）は非同期で行います（失敗しても提出は成功のまま）
- 同じトランザクションで、写真があり`selector`が空の付箋ごとに`pin_insights`を`queued`で作ります（[07_ai.md](07_ai.md)の10章。`ai.pin_insight.enabled`が`false`のときや、APIキーがないときは作らない）。読み取りはschedulerの仕事で行い、失敗しても提出は成功のままです
- レスポンスは、書いた本人向けのレビュー（`ReviewPresenter::forWriter`）です。`editable_until`（編集できる期限）を含みます
- 提出完了の画面（S-09）で、自分の作品がどうなったかを出すときは、画面が提出の前と後で`GET /me/unlock-status`を呼び、作品ごとの`locked_count`を比べます。提出のレスポンスには入れません

### GET /recommendations/review-targets

S-01の帯とS-09の提出後に出す、レビューを待っている作品です。点数の出し方は[10_analytics.md](10_analytics.md)の5章です。

```json
{ "data": [ { "id": "12", "slug": "ofukuro", "title": "おふくろの味", "...": "GET /projects の1件と同じ", "recommendation": { "id": "345", "score": 0.8123, "tech": 1.0, "few_reviews": 0.5, "recency": 0.4615 } } ] }
```

- `placement`：出す場所。`top`（S-01の帯、既定）か`after_submit`（S-09の提出後）。おすすめの記録に使います
- `limit`：件数。既定は3件、上限は10件（`config.php`の`limits.recommend_targets_default`と`limits.recommend_targets_max`）
- 除外するもの：自分がメンバーの作品、自分が提出済み（非表示になったものも含む）の作品、非公開、削除済み。下書きだけの作品は除外しない（書きかけを思い出してもらうため）
- 点数を計算する候補は、新しく登録された順に200件まで（`limits.recommend_candidates_max`）
- `recommendation`は点数とその内訳（技術の近さ、レビューの少なさ、新しさ。どれも0〜1）。画面で「得意な技術が近い」のような理由を出すときに使えます
- 返した作品は、おすすめを出した記録として`recommendations`に残します（[03_database.md](03_database.md)の3.20）。`recommendation.id`はその行のIDです

### POST /recommendations/{id}/click

おすすめの作品を押したときに、画面から送ります。作品の画面に移る前に送り、返事は待たなくてかまいません。

- 本文はなし。返事は204
- 自分に出したおすすめでなければ404
- 2回目からは何も変えません（初めて押した日時を残す）

### POST /projects/{slug}/update-logs

```json
{ "title": "登録後に完了メッセージを出すようにした", "body": "...", "change_url": "https://github.com/xxx/ofukuro/pull/12", "review_ids": ["88"], "pin_ids": ["301"] }
```

- `review_ids`はその作品のレビューで、作者が読めるものに限る
- `pin_ids`（なくてもよい）はその作品の付箋で、作者が読めるものに限る。投稿すると、その付箋に「直した」の印（`fixed_at`）を付け、`update_log_pins`に残す。付箋のレビューは`review_ids`に入れなくても、通知の対象に足す
- 投稿すると、該当レビューの`author_status`を`done`にし、レビューを書いた人に`update_log.published`を通知する
- `title`は1〜100字、`body`は1〜5000字（`config.php`の`limits.update_log_body_max`）、`change_url`は`https://`で始まるURL
- 作品の`last_update_log_at`を更新する（作品一覧の「最近更新された」と、継続の指標に使う）
- 成功：201と`{ "id": "15", "notified_reviewers": 2 }`。通知は、同じ人のレビューが複数選ばれても1人1件
- 本文に`draft_id`があれば、その下書き（MCPの`save_update_log_draft`が書いたもの）を公開したことにして、下書きを消す

### GET /projects/{slug}/update-log-drafts、DELETE /update-log-drafts/{id}

作者だけ。AIがMCPで書いた改善の記録の下書き（新しい順）と、その削除。1件の形は`{ "id", "title", "body", "change_url", "review_ids", "pin_ids", "client_name", "created_at" }`。`client_name`は書いたAIの名前（つないだときの名前）

### GET /projects/{slug}/improvement-chats、DELETE /improvement-chats/{id}

作品のメンバーだけ。付箋についてAIと話したやり取りの記録（[07_ai.md](07_ai.md)の9.8）と、その削除。返すのは自分が話した会話だけ。メンバーでなければ404。画面は`pin_id`（付箋のない前のレビューは`review_id`）で付箋ごとに分けて出す。

```json
{ "data": [{ "id": "7", "pin_id": "301", "review_id": null, "client_name": "Claude", "created_at": "...", "updated_at": "...", "messages": [{ "role": "user", "text": "...", "created_at": "..." }, { "role": "assistant", "text": "...", "created_at": "..." }] }] }
```

- 新しい会話から順に、発言は古い順に返す
- `pin_id`はどの付箋の会話か。付箋のない前のレビューの会話は`pin_id`が`null`で、`review_id`に入る
- 中身は作者とAIの言葉で、レビューの本文は返さない（AIが会話の中で引用していることはある）
- `DELETE /improvement-chats/{id}`は、自分が話した会話だけを消せる。204

### GET・PATCH /admin/users、/admin/projects、/admin/settings

運営の管理（S-18）。運営だけが呼べます（ほかは403）。変えたことは`audit_logs`に残します（`admin.user_update`、`admin.project_visibility`、`admin.settings_update`。前と後の値を`meta`に入れる）。

- `GET /admin/users?q=&affiliation=pending&page=1`：表示名かメールアドレスの部分一致。50件ずつ、新しい順。`meta`に`total`、`page`、`per_page`
  - 1件：`id`、`email`、`display_name`、`role`、`affiliation`、`email_verified`、`project_count`、`review_count`（提出済み）、`last_login_at`、`created_at`
- `PATCH /admin/users/{id}`：`{ "role": "admin" }`、`{ "affiliation": "campus" }`（承認待ちの人を学内やOB・OGにする）、`{ "avatar": null }`（ふさわしくないプロフィール画像を外す。`audit_logs`に`admin.avatar_remove`）
  - 自分の運営の権限は外せない（409）。運営が0人になる変更も409
- `GET /admin/projects?q=&visibility=public&page=1`：作品名かslugの部分一致。1件：`id`、`slug`、`title`、`visibility`、`review_count`、`widget_connected`、`members`（表示名を「、」でつないだもの）、`last_activity_at`、`created_at`
- `PATCH /admin/projects/{id}`：`{ "visibility": "private" }`で非公開、`"public"`で戻す
- `DELETE /admin/projects/{id}`：作品を論理削除する（`deleted_at`）。届いたレビューは消さない。204。ないか削除済みなら404。`audit_logs`に`admin.project_delete`
- `DELETE /admin/users/{id}`：ユーザーを論理削除する（`deleted_at`）。ログインできなくし、メールアドレスは`deleted-{id}@deleted.invalid`に置き換える（同じアドレスでまた登録できるように）。プロフィール画像は消す。書いたレビューは残し、名前は「退会したユーザー」と出す。この人のほかにメンバーがいない作品も一緒に論理削除する。返す形は`{ "deleted_projects": 1 }`。自分と、最後の運営は消せない（409）。ないか削除済みなら404。`audit_logs`に`admin.user_delete`
- `GET /admin/settings`：画面から変えられる設定と、いまの値。1件：`key`、`value`、`type`（`int`、`bool`、`enum`）、`label`、`min`、`max`、`options`
- `PATCH /admin/settings`：`{ "unlock.mode": "one_for_one", "review.edit_hours": 48 }`のようにまとめて送る。1つでも誤りがあれば何も変えずに422（`fields`にキーごとの理由）
  - 変えられるのは`unlock.mode`、`unlock.alumni_counts`、`review.edit_hours`、`ai.daily_limit_per_project`、`tracking.retention_days`、`reminder.days_since_update`、`mcp.per_minute`。範囲は`AdminManageService::SETTINGS`
  - `unlock.exempt_roles`と`ai.model`は、間違えたときの影響が大きいので画面からは変えない

### PUT・DELETE /reviews/{id}/helpful、PATCH /reviews/{id}/author-status

- 作者（作品のメンバー）が、読める（解放済みの）レビューにだけ付けられる。読めないものは404
- 「役に立った」は、初めて付けたときだけ、書いた人に`review.helpful`を通知する（メールなし）
- `author_status`は`none`・`planned`・`done`・`wontfix`

### PUT・DELETE /pins/{id}/fixed

- 作者が、読める（解放済みの）レビューの付箋にだけ付けられる。読めないものは404
- 返り値は`{ "id": "301", "fixed": true }`。作者に返すレビューの付箋には`fixed`（真偽値）が入る

### GET /me/reviews

自分が書いたレビュー（新しい順）と、実績を返します（S-12「あなたのレビューで直った作品」）。

```json
{
  "data": [{ "id": "88", "project": { "slug": "ofukuro-no-aji", "title": "おふくろの味" }, "submitted_at": "...", "status": "submitted", "author_status": "done", "helpful_count": 1, "led_to_update": true }],
  "meta": { "written": 5, "helpful": 2, "led_to_update": 1, "improved_projects": 1 }
}
```

### POST /projects/{slug}/suggestions

- 1作品1日3回まで（429）。回数の数え方と月の費用の上限は[07_ai.md](07_ai.md)の7章
- 上限に達したときは429で、`Retry-After`に翌日の0時（日本時間）か翌月の1日までの秒数を入れる。`error.message`は、1日の上限なら「この作品の今日の改善提案の回数を使い切りました」、月の上限なら「今月はAIの利用上限に達しました」
- 解放済みのレビューが0件なら422（`"解放済みのレビューがありません"`）
- レスポンス：202と`{ "id": "45", "status": "queued" }`。画面は`GET /suggestions/45`を3秒おきに呼んで、`done`か`failed`になるまで待つ

### GET /projects/{slug}/suggestions

新しい順に最大20件。1件の形は`GET /suggestions/{id}`と同じです。

```json
{
  "data": [ { "id": "45", "status": "done", "...": "..." } ],
  "meta": { "remaining_today": 2, "limit_reason": null }
}
```

- `remaining_today`：今日あと何回頼めるか（0以上）
- `limit_reason`：頼めない理由。`null`（頼める）、`"daily"`（今日の回数を使い切った）、`"monthly"`（月の費用の上限に達した）。`"monthly"`のときは`remaining_today`も0にする。画面はこれを見て、ボタンを押せなくし、[07_ai.md](07_ai.md)の8章の文言を出す

### GET /suggestions/{id}

```json
{
  "data": {
    "id": "45",
    "status": "done",
    "created_at": "2026-12-16T03:00:00.000Z",
    "review_count": 5,
    "file_count": 12,
    "repo_read": true,
    "failure_reason": null,
    "overall": "登録まわりで迷う人が多いので、まず登録後の表示を直すのがよさそうです",
    "items": [
      {
        "id": "301",
        "rank": 1,
        "title": "登録後に完了メッセージを出す",
        "rationale": "...",
        "evidence_review_ids": ["88"],
        "evidence_behavior": "...",
        "consistency": "consistent",
        "consistency_note": null,
        "related_files": ["src/pages/Register.tsx"],
        "steps": ["..."],
        "prompt": "...",
        "effort": "S",
        "decision": null
      }
    ]
  }
}
```

- `review_count`、`file_count`：プロンプトに入れたレビューとファイルの数（`ai_suggestions.input_summary`から）。入力を集め終わるまで（`queued`のあいだ）は`null`
- `repo_read`：GitHubのリポジトリを読めたか。`false`なら、画面は「リポジトリを読めなかったので、ファイルの指定はありません」と出す（[07_ai.md](07_ai.md)の8章）。入力を集め終わるまでは`null`
- `failure_reason`：`failed`のときの理由。`"ai_unavailable"`（AIのサービスにつながらなかった）か`"invalid_output"`（直してもらっても出力が壊れていた）。どちらも回数は消費しない。それ以外のときは`null`。`ai_suggestions.error`の中身（調査用）は返さない
- `items`：`done`のときだけ入る。中身は[07_ai.md](07_ai.md)の4.3の形に、`id`、`rank`（1が最優先）、`decision`を足したもの。並びは`rank`の順
- `decision`：`null`（まだ決めていない）、`"adopted"`（採用）、`"skipped"`（見送り）。DBの`ai_suggestion_items.decision`の`none`は`null`で返す

### PATCH /suggestion-items/{id}

- 本文：`{ "decision": "adopted" }`。`"adopted"`、`"skipped"`、`null`（決めたのを取り消す）のどれか
- 決めた日時を`decided_at`に入れる（`null`にしたら消す）
- レスポンス：更新した1件（`GET /suggestions/{id}`の`items`の1件と同じ形）

### GET /projects/{slug}/insights

作品のメンバーだけ（ほかの人は404）。行動ログを集計した数だけを返し、人ごとの記録は返しません。定義は[10_analytics.md](10_analytics.md)の2.1と6章です。

クエリ：`days`（`7`、`30`、`all`。省略すると`30`）、`path`（ヒートマップの画面。省略するとセッション数がいちばん多い画面）、`device`（`pc`か`mobile`。省略すると`pc`）

ウィジェットのない作品のために、レビューと付箋から数えた`reviews`も返します（[10_analytics.md](10_analytics.md)の2.1）。

```json
{
  "data": {
    "period": { "days": "30", "from": "2026-11-16", "to": "2026-12-16" },
    "tracking_enabled": true,
    "truncated": false,
    "sessions": 132,
    "reviewer_sessions": 9,
    "avg_session_sec": 95,
    "devices": { "pc": 80, "mobile": 48, "tablet": 4, "unknown": 0 },
    "daily": [ { "date": "2026-12-15", "sessions": 12 }, { "date": "2026-12-16", "sessions": 20 } ],
    "pages": [
      { "path": "/", "sessions": 132, "pageviews": 150, "avg_duration_sec": 21, "avg_scroll_depth": 48, "exit_rate": 0.41, "clicks": 210, "errors": 0 },
      { "path": "/register", "sessions": 54, "pageviews": 60, "avg_duration_sec": 63, "avg_scroll_depth": 80, "exit_rate": 0.62, "clicks": 95, "errors": 3 }
    ],
    "funnel": [ { "path": "/", "sessions": 132 }, { "path": "/register", "sessions": 54 }, { "path": "/home", "sessions": 20 } ],
    "dead_clicks": [ { "path": "/register", "selector": "form > button.primary", "sessions": 7 } ],
    "heatmap": { "path": "/register", "device": "mobile", "grid": 20, "clicks": 95, "cells": [[0,0,1], [5,12,30]] },
    "reviews": {
      "submitted": 6,
      "drafts": 2,
      "devices": { "pc": 4, "mobile": 2, "tablet": 0, "unknown": 0 },
      "pins": 15,
      "fixed_pins": 5,
      "median_duration_sec": 420,
      "flow": { "started": 8, "with_pins": 7, "sent": 6 },
      "daily": [ { "date": "2026-12-15", "reviews": 2 }, { "date": "2026-12-16", "reviews": 4 } ],
      "screens": [ { "path": "/register", "pins": 8, "reviewers": 4, "fixed": 3 } ]
    }
  }
}
```

- 期間は、セッションの始まりとイベントの時刻で区切ります。`daily`と`period`の日付は日本時間で、セッションのない日も0で並べます
- `avg_session_sec`と`avg_duration_sec`は、`insights.max_duration_sec`（30分）を超えるものを外します。`avg_scroll_depth`はスクロールしたセッションだけの平均で、なければ`null`
- `exit_rate`：その画面がセッションの最後に見た画面だった割合
- `funnel`：作者が「主な画面の順番」を登録する設定はまだないので、セッション数の多い順に`insights.funnel_steps`（5）個並べ、前の画面をすべて見たセッションのうち、その画面も見た数を数えます
- `dead_clicks`：空振りクリック。1セッションで同じ要素を`insights.dead_click_min`（3）回以上押し、最後に押してから`insights.dead_click_window_sec`（10秒）のうちに画面が変わらなかったもの。画面と要素ごとに起きたセッションの数で、多い順に10件
- `errors`：ウィジェットが拾ったJavaScriptのエラーの数
- `heatmap`：画面を`grid`×`grid`のマスに分けたクリックの数（`[x, y, 回数]`）。タブレットはスマートフォンに入れます。背景の画像は、まだ返しません（付箋のスクリーンショットはレビューの一部なので、解放のルールを通さずには出せないため）
- 集計表（`behavior_daily`、`behavior_click_cells`）を作る定期処理はまだないので、毎回生のイベントから数えます。1回に読むのは新しいほうから`insights.max_events`件までで、超えたら`truncated: true`
- `tracking_enabled`が`false`なら、S-08は「行動ログを取っていません」と出します
- `reviews`は、行動ログがなくても返します。`submitted`、`devices`、`pins`、`fixed_pins`、`daily`、`screens`は期間内に`submitted_at`がある提出済みレビューから、`drafts`と`flow`は期間内に作られたレビューから数えます
- `median_duration_sec`は付箋のあるレビューがなければ`null`
- `reviews`には文や書いた人を入れません。まだ読めないレビューも数に入れます

### GET /admin/dashboard

運営ダッシュボード（S-17）の数字です。運営アカウントだけが呼べます（ほかは403）。数え方は[10_analytics.md](10_analytics.md)の2.2、2.3、3章のとおりで、運営アカウントが登録した作品、非公開の作品、削除した作品は数えません。

計算した結果は`settings`の`analytics.dashboard`に置き、`config.php`の`limits.dashboard_cache_sec`（初期値3600秒）のあいだは置いたものを返します。`?refresh=1`を付けると計算し直します。

```json
{
  "data": {
    "computed_at": "2026-12-16T03:00:00.000Z",
    "small_sample": true,
    "metrics": {
      "projects": { "count": 12, "by_origin": { "hackathon": 9, "personal": 3 } },
      "reviews": { "count": 30, "reviewers": 11, "median_per_project": 2 },
      "updated_after_review": { "confirmed": 3, "broad": 6, "received_review": 10, "broad_rate": 0.6 },
      "days_to_update": { "median": 4, "updated": 6, "not_yet": 4 },
      "active_after_month": { "active": 5, "eligible": 8, "rate": 0.625 }
    },
    "platform": {
      "reviewer_share": { "reviewers": 11, "members": 20, "period_days": 30, "rate": 0.55 },
      "zero_review_projects": { "count": 2, "days": 14 },
      "helpful": { "unlocked": 25, "helpful": 9, "rate": 0.36 }
    },
    "post_unlock": {
      "mode": "all_after_one", "teams": 10,
      "total": { "written": 30, "after_unlock": 18, "rate": 0.6 },
      "settled": { "teams": 6, "written": 20, "after_unlock": 13, "rate": 0.65 }
    },
    "survival": {
      "inactive_days": 30,
      "all": { "projects": 12, "stopped": 4, "at_30_days": 0.8333, "steps": [{ "day": 12, "at_risk": 12, "stopped": 2, "survival": 0.8333 }] },
      "with_reviews": { "projects": 10, "stopped": 2, "at_30_days": 0.9, "steps": [] },
      "without_reviews": { "projects": 2, "stopped": 2, "at_30_days": 0.5, "steps": [] }
    }
  }
}
```

- `small_sample`：作品が`settings`の`metrics.small_sample_projects`（初期値20）より少ないとき`true`。画面では割合ではなく、`3/10作品`のように数で見せる（10_analytics.mdの2.3の注意）
- 割合は、分母が0のとき`null`
- `steps`は、止まった作品があった日ごとの生存曲線の値。画面で階段の形に描く

### GET /admin/export/{table}

分析用のCSVを書き出します（[10_analytics.md](10_analytics.md)の7章）。運営アカウントだけが呼べます（ほかは403）。いま書き出せるのは`projects_activity`だけで、ほかの表は404です（使う分析ができたときに足します）。

- 返すもの：`Content-Type: text/csv; charset=utf-8`、`Content-Disposition: attachment; filename="projects_activity-20261217.csv"`。1行目は列の名前で、BOMは付けません（Pythonの`pandas.read_csv`でそのまま読めるように）
- IDは、`config.php`の`export.id_salt`を鍵にしたHMAC-SHA256の先頭16文字に置き換えます。何度書き出しても同じIDになり、元のIDは分かりません。`export.id_salt`が空のときは書き出しません（500）
- 日付は`config.php`の`app.timezone`（初期値`Asia/Tokyo`）の日付です。運営ダッシュボードの生存曲線も、同じ日の区切りで数えます
- 運営アカウントが登録した作品と、削除した作品は入れません。非公開にした作品は入れます（分析では続いたかどうかを見るため）

`projects_activity`の列は、[10_analytics.md](10_analytics.md)の7章の表のとおりです。

## 4. ウィジェット用エンドポイント

詳しくは[06_widget.md](06_widget.md)。共通の決まりは次のとおりです。

- すべて`Origin`ヘッダーを見て、`project_origins`に登録されたオリジンにだけ`Access-Control-Allow-Origin`を返す
- Cookieは使わない（`credentials: "omit"`）。プリフライト（OPTIONS）に応答する
- `widget_key`はリクエストボディに入れる
- レビュー中の呼び出しは、`Authorization: Bearer <レビュー用トークン>`を付ける
- 受け付けは1オリジンにつき毎分120リクエストまで

### GET・PATCH /projects/{slug}/widget、PUT /projects/{slug}/origins、POST /projects/{slug}/widget-key

作品のメンバーだけ。ウィジェットの設定の画面（S-07）はなくしたので、今は画面からは使っていません。すでにウィジェットを入れている作品のために残しています。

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

### 学内の確認とOB・OGの申請

- `POST /me/campus-verification`：`{ "email": "..." }`。大学のドメインでなければ422（`fields.email`）。すでに学内なら409。送りすぎは429。送ったら202で`{ "data": { "email": "...", "expires_at": "..." } }`
- `POST /campus-verification/confirm`：`{ "token": "..." }`。ログインしていなくても、トークンを送ったアカウントを確かめる（大学のメールを、ログインしていないブラウザで開くことが多いため）。期限切れ、使用済み、ログインしていてほかの人のトークンは400（`invalid_token`）。確かめたら200で、ログインしていれば自分のユーザー（`affiliation: "campus"`）、していなければ`display_name`と`affiliation`だけ
- `POST /me/alumni-application`：`{ "name": "...", "graduation_year": 2024 }`。名前は1〜50字、卒業年度は大学ができた年から今年まで。学内かOB・OGの人、申請中の人は409。201で申請を返す
- `GET /admin/alumni-applications`：申請した人（表示名、メールアドレス）、`name`、`graduation_year`、`status`、`created_at`。50件ずつ、新しい順
- `POST /admin/alumni-applications/{id}/approve`・`/reject`：申請中のものだけ（ほかは409）。断る理由は1〜300字で、本人に見せる。どちらも本人に通知する
- ユーザーを返すところ（`/auth/me`、レビューを書いた人、チームのメンバー）には`affiliation`と`popular`（届いたレビューが`badge.popular_reviews`以上か）を付ける
