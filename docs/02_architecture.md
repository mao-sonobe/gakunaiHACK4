# 02. システム構成

## 1. 全体像

```mermaid
flowchart LR
  subgraph User["利用者のブラウザ"]
    SPA["プラットフォーム画面<br>(React SPA)"]
    APP["各チームの作品<br>(+ widget.js)"]
  end

  subgraph Teacher["先生のサーバー（PHP）"]
    APACHE["Apache + .htaccess"]
    STATIC["静的ファイル<br>/ (SPA) /widget.js"]
    API["PHP API<br>/api/*"]
    DB[("MySQL / MariaDB")]
    FILES["アップロード画像<br>storage/"]
    CRON["定期処理<br>(cron またはアクセス時処理)"]
  end

  subgraph External["外部サービス"]
    GH["GitHub REST API"]
    LLM["LLM API<br>(Claude API)"]
    MAIL["メール送信<br>(SMTP)"]
    DEPLOY["各チームのデプロイ先<br>(Vercel, Render など)"]
  end

  SPA -->|HTTPS| APACHE
  APACHE --> STATIC
  APACHE --> API
  API --> DB
  API --> FILES
  API --> GH
  API --> LLM
  API --> MAIL
  CRON --> API
  APP -->|作品の表示| DEPLOY
  APP -->|widget.js 読み込み| STATIC
  APP -->|付箋・行動ログ送信 CORS| API
```

プラットフォームと作品は別のサーバーで動きます。作品のコードは先生のサーバーには置きません。作品とプラットフォームをつなぐのは、作者が作品に埋め込むウィジェット（`widget.js`）だけです。

## 2. 構成要素

| 要素 | 置き場所 | 役割 |
| --- | --- | --- |
| Web（SPA） | `web/` → ビルドして`server/public/`へ | プラットフォームの画面 |
| API | `server/` | 認証、作品、レビュー、解放判定、ウィジェットの受け口、AI呼び出し |
| ウィジェット | `widget/` → ビルドして`server/public/widget.js`へ | 作品の画面上での付箋と行動ログ |
| DB | 先生のサーバーのMySQL | すべてのデータ |
| 分析 | `analysis/` | 生存分析などのノートブック（Python、ローカルで実行） |

## 3. 技術選定

| 層 | 採用 | 理由 | 代わりの案 |
| --- | --- | --- | --- |
| サーバー言語 | PHP 8.1以上（フレームワークなし、Composerは使えれば使う） | 先生のサーバーがPHPしか動かない。共用サーバーでも動くよう、常駐プロセスやDockerに頼らない | Slim Framework（Composerが使えるなら）|
| ルーティング | `public/index.php`に全リクエストを集め、自前の小さなルーターで振り分ける | `.htaccess`の`mod_rewrite`だけで動く | — |
| DB | MySQL 5.7以上またはMariaDB 10.3以上。PDOで接続 | 共用サーバーで一般的。PDOならSQLiteにも切り替えやすい | SQLite（MySQLが使えない場合） |
| フロントエンド | React 18 + TypeScript + Vite | チームが慣れている。ビルドすると静的ファイルになるのでPHPサーバーに置ける | — |
| UIの部品 | Tailwind CSS + 自前の部品 | 依存を増やさず、デザインをそろえやすい | — |
| 状態管理・通信 | TanStack Query | APIの取得とキャッシュを任せられる | fetchのみ |
| ウィジェット | TypeScript（依存ライブラリなし）+ esbuildで1ファイルにまとめる | 作品の表示を遅くしないよう小さくする | — |
| スクリーンショット | html2canvas（付箋を貼るときだけ遅れて読み込む） | 画面全体を画像にできる。普段は読み込まない | スクリーンショットなし（要素の位置だけ） |
| AI | Claude API（PHPからcURLで呼ぶ） | 長い入力（レビュー＋コード）を扱える。JSONで返させやすい | OpenAI API |
| GitHub連携 | GitHub REST API（公開リポジトリのみ、読み取り） | 最終コミット日、ファイル構成、主要ファイルを取れる | — |
| メール | PHPMailer + 大学または外部のSMTP | 共用サーバーの`mail()`は届かないことがある | 通知はプラットフォーム内だけにする |
| ローカル開発 | Docker Compose（php:8.2-apache + MariaDB） | 先生のサーバーに近い環境を全員の手元に作る | XAMPP |
| テスト | PHPUnit、Vitest、Playwright（最低限） | 層ごとに標準的なもの | — |

### 自分たちのドメインではなく先生のサーバーに置く理由

自分たちで借りたドメインやサーバーに置くと、自分たちが卒業したあと、契約の更新や支払いをする人がいなくなり、プラットフォームごと止まってしまいます。先輩たちの作品や研究の基盤が、半年ほどで使われなくなったのと同じことが起きます。

先生のサーバーなら、自分たちが卒業しても学部の中で維持されます。運営を次の代に引き継ぐときも、サーバーの権限と手順書を渡すだけで済みます（[01_requirements.md](01_requirements.md)のNFR-08）。このプラットフォームは続くことそのものが価値なので、置き場所も続くものを選びます。

### PHPで書く理由

作品を先生のサーバーで動かすなら、すべての作品をPHPに変換する必要があり、サーバーの設定が要る機能も動きません。そこで役割を分けます。先生のサーバーではプラットフォーム本体だけを動かし、作品は各チームが自分でデプロイします。こうすると、PHPと他の言語の間でリクエストを転送する二重処理が要りません。他人のコードを先生のサーバーで動かさずに済むので、セキュリティの面でも安全です。

## 4. リクエストの流れ

### 4.1 画面の表示

```mermaid
sequenceDiagram
  participant B as ブラウザ
  participant A as Apache
  participant P as PHP API
  participant D as DB
  B->>A: GET /projects/12
  A-->>B: index.html（SPA）
  B->>A: GET /api/projects/12
  A->>P: index.php → ルーター
  P->>D: SELECT
  D-->>P: 結果
  P-->>B: JSON
```

`/api/`で始まらないパスはすべて`index.html`を返し、画面の切り替えはSPAが行います。

### 4.2 作品の画面の上でレビューする

```mermaid
sequenceDiagram
  participant R as レビュアー
  participant S as プラットフォーム
  participant W as 作品+widget.js
  R->>S: 「使ってレビューする」
  S->>S: レビュー下書きと一時トークン(15分)を作る
  S-->>R: 作品のURL?fbp_t=トークン を新しいタブで開く
  R->>W: 作品を使う
  W->>S: POST /api/widget/session（トークン）
  S-->>W: レビュアー確認OK、下書きID
  W->>S: POST /api/widget/events（行動ログ、まとめて）
  R->>W: 付箋を貼る
  W->>S: POST /api/widget/pins（位置、コメント、画像）
  R->>W: 「レビューを仕上げる」
  W-->>R: プラットフォームのレビュー画面へ戻る
  R->>S: 構造化項目を書いて送信
  S->>S: 解放判定、作者へ通知
```

### 4.3 AI改善提案

```mermaid
sequenceDiagram
  participant O as 作者
  participant S as PHP API
  participant D as DB
  participant G as GitHub
  participant L as Claude API
  O->>S: POST /api/projects/12/suggestions
  S->>D: 解放済みレビュー、行動ログ集計
  S->>G: ファイル構成、README、関係するファイル
  S->>S: プロンプトを組み立てる（上限を超えたら削る）
  S->>L: messages API
  L-->>S: JSON（改善候補）
  S->>S: JSONの形を検証
  S->>D: ai_suggestions に保存
  S-->>O: 結果
```

LLMの応答には数十秒かかることがあります。共用サーバーでPHPの実行時間の上限に引っかかる場合は、「受け付け」だけ返して、画面から数秒おきに状態を確認する形にします（[07_ai.md](07_ai.md)）。

## 5. デプロイ構成

### 5.1 先生のサーバーに置くもの

```
（公開ディレクトリ, 例: ~/public_html/fbp/）
├── .htaccess          # /api/* と SPA のルーティング、セキュリティヘッダー
├── index.php          # すべての /api/* を受ける入口
├── index.html         # SPA
├── assets/            # SPA のJS・CSS
└── widget.js          # ウィジェット

（公開ディレクトリの外, 例: ~/fbp_app/）
├── src/               # PHP のクラス
├── config/config.php  # DB接続、APIキーなど（Gitに入れない）
├── migrations/        # SQL
├── storage/uploads/   # スクリーンショット、付箋画像
├── storage/logs/      # アプリのログ
└── vendor/            # Composer（使える場合）
```

設定ファイルとソースは公開ディレクトリの外に置き、ブラウザから直接読めないようにします。公開ディレクトリの外に置けないサーバーなら、`.htaccess`で`src/`と`config/`へのアクセスを拒否します。

### 5.2 デプロイの手順（予定）

1. 手元で`make build`を実行する（SPAとウィジェットをビルドし、`dist/`にまとめる）
2. `dist/`をSFTP（またはSSHがあれば`rsync`）でサーバーに上げる
3. 初回またはDBを変えたときは、`migrations/`のSQLを流す（SSHがなければphpMyAdminなどから）

SSHが使えるかで手順が変わるので、先生に確認してから[11_dev_guide.md](11_dev_guide.md)を更新します。

### 5.3 定期処理

| 処理 | 頻度 | 内容 |
| --- | --- | --- |
| GitHub同期 | 1日1回 | 全作品の最終コミット日、コミット数を取得する |
| 行動ログ集計 | 1時間に1回 | 生ログを作品・画面・日ごとに集計する |
| 行動ログ削除 | 1日1回 | 180日より古い生ログを消す |
| 思い出し通知 | 1日1回 | 最終更新から30日たった作品の作者に通知する |
| バックアップ | 1日1回 | DBをダンプして保存する |

cronが使えない場合は、APIへのアクセス時に「前回の実行から一定時間たっていたら実行する」形にします（`jobs`テーブルで最終実行時刻を管理）。

## 6. 先生のサーバーについて確認が必要なこと

| 項目 | なぜ必要か | 使えないときの対応 |
| --- | --- | --- |
| PHPのバージョン | 8.1の型や構文を使う | 7.4なら書き方を合わせる |
| MySQLが使えるか、バージョン | DB設計の前提 | SQLiteにする |
| SSHで入れるか | デプロイ、マイグレーション、Composer | SFTPとphpMyAdminで代用 |
| Composerが使えるか | ライブラリ（PHPMailerなど）の導入 | `vendor/`を手元で作って一緒に上げる |
| cronが使えるか | 定期処理 | アクセス時処理にする |
| 外向きの通信（GitHub、Claude API、SMTP） | 連携機能 | 使えなければAIとGitHub連携は別の置き場所を考える |
| PHPの実行時間の上限 | AIの呼び出し | 非同期の形にする |
| `.htaccess`と`mod_rewrite` | ルーティング | `index.php?route=`の形にする |
| HTTPS | ウィジェットのCORSとCookie | 必須。なければ導入をお願いする |
| 学外に公開していいか | OB・OGの利用 | 学内だけにする |
| 容量 | 画像と行動ログ | 画像を縮小、ログの保存期間を短くする |
