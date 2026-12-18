# 02. システム構成

## 1. 全体像

```mermaid
flowchart LR
  subgraph User["利用者のブラウザ"]
    SPA["プラットフォーム画面<br>(React SPA)"]
    APP["各チームの作品<br>(+ widget.js)"]
  end

  subgraph Server["EC2（福原研）・Docker Compose"]
    PROXY["proxy<br>Caddy（HTTPS）"]
    APACHE["web<br>Apache + .htaccess"]
    STATIC["静的ファイル<br>/ (SPA) /widget.js"]
    API["PHP API<br>/api/*"]
    WORKER["worker<br>AI処理の待ち行列"]
    CRON["scheduler<br>定期処理"]
    DB[("db<br>MariaDB")]
    FILES["アップロード画像<br>storage/"]
  end

  subgraph External["外部サービス"]
    GH["GitHub REST API"]
    LLM["LLM API<br>(Claude API)"]
    MAIL["メール送信<br>(SMTP)"]
    DEPLOY["各チームのデプロイ先<br>(Vercel, Render など)"]
  end

  SPA -->|HTTPS| PROXY
  PROXY --> APACHE
  APACHE --> STATIC
  APACHE --> API
  API --> DB
  API --> FILES
  API --> GH
  API --> LLM
  API --> MAIL
  WORKER --> DB
  WORKER --> LLM
  CRON --> DB
  CRON --> GH
  CRON --> MAIL
  APP -->|作品の表示| DEPLOY
  APP -->|widget.js 読み込み| PROXY
  APP -->|付箋・行動ログ送信 CORS| PROXY
```

プラットフォームと作品は別のサーバーで動きます。作品のコードはプラットフォームのサーバーには置きません。作品とプラットフォームをつなぐのは、作者が作品に埋め込むウィジェット（`widget.js`）だけです。

## 2. 構成要素

| 要素 | 置き場所 | 役割 |
| --- | --- | --- |
| Web（SPA） | `web/` → ビルドして`server/public/`へ | プラットフォームの画面 |
| API | `server/` | 認証、作品、レビュー、解放判定、ウィジェットの受け口、AI呼び出し |
| ウィジェット | `widget/` → ビルドして`server/public/widget.js`へ | 作品の画面上での付箋と行動ログ |
| DB | EC2の中のMariaDB（コンテナ） | すべてのデータ |
| 裏の処理 | `server/bin/`（worker、schedulerのコンテナ） | AIの待ち行列、GitHub同期、通知、集計、バックアップ |
| 分析 | `analysis/` | 生存分析などのノートブック（Python、ローカルで実行） |

## 3. 技術選定

| 層 | 採用 | 理由 | 代わりの案 |
| --- | --- | --- | --- |
| 置き場所 | EC2（中村先生が福原研のAWSに用意）でDocker Composeを動かす | 学外から使える。常駐ができる。手元と同じ構成がそのまま動く | 石橋先生の共用サーバー（PHPのみ、常駐なし）。移せる先として残す |
| HTTPS | Caddy（Let's Encryptの証明書を自動で取る） | 設定が少なく、証明書の更新を忘れない | nginx + certbot |
| サーバー言語 | PHP 8.1以上（フレームワークなし、Composer） | 最初は石橋先生の共用サーバー（PHPのみ）を前提に作り始めた。EC2とDockerに変えた今も、作った分を生かしてPHPで進める。HTTPの処理は常駐なしでも動く作りを保ち、共用サーバーにも移せるようにする | Python（Flask、FastAPI）、Node.js。AIや分析の部分だけPythonのコンテナに分けることもできる |
| ルーティング | `public/index.php`に全リクエストを集め、自前の小さなルーターで振り分ける | `.htaccess`の`mod_rewrite`だけで動く | — |
| DB | MariaDB 10.6（コンテナ）。PDOで接続 | 手元と本番で同じものを使える。共用サーバーでも一般的なMySQL系なので、移すときも書き換えが少ない | MySQL 8.0 |
| フロントエンド | React 18 + TypeScript + Vite | チームが慣れている。ビルドすると静的ファイルになるので、webコンテナから配れる | — |
| UIの部品 | Tailwind CSS + 自前の部品 | 依存を増やさず、デザインをそろえやすい | — |
| 状態管理・通信 | TanStack Query | APIの取得とキャッシュを任せられる | fetchのみ |
| ウィジェット | TypeScript（依存ライブラリなし）+ esbuildで1ファイルにまとめる | 作品の表示を遅くしないよう小さくする | — |
| スクリーンショット | html2canvas（付箋を貼るときだけ遅れて読み込む） | 画面全体を画像にできる。普段は読み込まない | スクリーンショットなし（要素の位置だけ） |
| AI | Claude API（PHPからcURLで呼ぶ） | 長い入力（レビュー＋コード）を扱える。JSONで返させやすい | OpenAI API |
| GitHub連携 | GitHub REST API（公開リポジトリのみ、読み取り） | 最終コミット日、ファイル構成、主要ファイルを取れる | — |
| メール | PHPMailer + 大学または外部のSMTP | サーバーの`mail()`は迷惑メール扱いされやすい | 通知はプラットフォーム内だけにする |
| ローカル開発 | Docker Compose（php:8.2-apache + MariaDB） | 本番（EC2）と同じ構成を全員の手元に作る | — |
| テスト | PHPUnit、Vitest、Playwright（最低限） | 層ごとに標準的なもの | — |

### 置き場所の考え方（卒業後も続くこと）

自分たちで借りたドメインやサーバーに置くと、自分たちが卒業したあと、契約の更新や支払いをする人がいなくなり、プラットフォームごと止まってしまいます。先輩たちの作品や研究の基盤が、半年ほどで使われなくなったのと同じことが起きます。このプラットフォームは続くことそのものが価値なので、置き場所も続くものを選びます。

- 普段は、中村先生が福原研のAWSに用意してくれたEC2で動かします。持ち主は研究室なので、個人の契約のように卒業で止まることはありません。卒業後に次の代へ接続の権限を渡せるかは、中村先生に確認します（6章）
- EC2が使えなくなったときに備えて、どこにでも移せるようにしておきます。Docker Composeと手順書があれば別のサーバーで同じものが動き、DBは毎日バックアップします。HTTPの処理は常駐なしでも動く作りを保つので、石橋先生の共用サーバー（PHP）にも移せます。その場合、workerとschedulerの代わりに、アクセス時処理か外からの定期呼び出し（GitHub Actionsから`/api/cron/run`）を使います

### 作品をプラットフォームで動かさない理由

作品をプラットフォームのサーバーで動かすなら、言語や構成がばらばらな作品をすべて受け入れる必要があり、サーバーの設定が要る機能も動きません。そこで役割を分けます。プラットフォームのサーバーではプラットフォーム本体だけを動かし、作品は各チームが自分でデプロイします。他人のコードを自分たちのサーバーで動かさずに済むので、セキュリティの面でも安全です。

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

LLMの応答には数十秒かかることがあります。APIは「受け付け」だけ返し、workerコンテナが待ち行列から順に処理します。画面は数秒おきに状態を確認します（[07_ai.md](07_ai.md)）。

## 5. デプロイ構成

### 5.1 EC2の構成

`compose.prod.yml`で次のコンテナを動かします。手元用の`docker-compose.yml`とは別のファイルで、重ねずに`compose.prod.yml`だけを指定します。

| コンテナ | 中身 | 外に開くか |
| --- | --- | --- |
| proxy | Caddy。HTTPSを受け、webへ渡す。証明書は自動で取って更新する | 80、443 |
| web | Apache + PHP。`server/public/`（SPA、`widget.js`、`/api/*`） | 開かない（proxyからだけ） |
| worker | `php bin/worker.php`。AI改善提案の待ち行列を順に処理する | 開かない |
| scheduler | 1分ごとに`php bin/cron.php`を動かし、5.3の定期処理のうち時間が来たものを実行する | 開かない |
| db | MariaDB 10.6。データはボリュームに保存する | 開かない |

- 画面（`web/`）とウィジェット（`widget/`）のビルド結果と`server/vendor/`はGitに入れないので、`docker/php/Dockerfile.prod`のビルドの中で`npm run build`と`composer install --no-dev`をして、イメージに入れます
- webから見た接続元は、すべてproxyのIPアドレスになります。接続元のIPアドレスを使う処理（IPごとの回数制限など）を作るときは、Caddyが付ける`X-Forwarded-For`を、接続元がproxyのときだけ信じます。HTTPSかどうかも`X-Forwarded-Proto`で見ます。今のログインの回数制限はメールアドレスごと、ウィジェットはオリジンごとに数えるので、IPアドレスは使いません
- 設定ファイル（`config.php`）とAPIキーはEC2の中にだけ置き、リポジトリには入れません
- アップロード画像とログは、ボリュームに保存します
- EC2のセキュリティグループで開けるのは、22（SSH、接続元を絞る）、80、443だけです

### 5.2 デプロイの手順

mainにマージされると、自動で本番に出ます。手順と止め方は[ops/README.md](../ops/README.md)にあります。

1. CIが通ると、`.github/workflows/image.yml`が本番用のイメージ（画面、ウィジェット、PHPのライブラリのビルドを含む）を作り、GHCRに置きます
2. EC2のタイマーが5分おきに`ops/auto-deploy.sh`を動かし、新しいイメージがあれば、DBの控えを取ってから入れ替え、`php bin/migrate.php`を流します
3. DBの更新か状態確認（`/api/health`）が失敗したら、前の版に戻します。DBの更新は戻らないので、控えから戻すかは人が決めます

EC2の鍵はGitHubに預けません。t2.microでビルドすると重いので、ビルドはGitHub側で行います。

### 5.3 定期処理

| 処理 | 頻度 | 内容 |
| --- | --- | --- |
| GitHub同期 | 1日1回 | 全作品の最終コミット日、コミット数を取得する |
| サムネイル | 1分に1回 | 登録したばかりの作品と、デプロイ先URLかGitHubリポジトリを変えた作品のサムネイルを、1回に5件まで取る。作者が画像を選んだ作品は取らない（[04_api.md](04_api.md)の`POST /projects/{slug}/thumbnail`） |
| 行動ログ集計 | 1時間に1回 | 生ログを作品・画面・日ごとに集計する |
| 行動ログ削除 | 1日1回 | 180日より古い生ログを消す |
| 思い出し通知 | 1日1回 | 最終更新から30日たった作品の作者に通知する |
| バックアップ | 1日1回 | DBをダンプし、EC2の外にも保存する（下の「バックアップ」） |

schedulerコンテナが動かします。二重に動かないよう、`jobs`テーブルで最終実行時刻と実行中かどうかを管理します（[03_database.md](03_database.md)の3.19）。共用サーバーに移したときは、APIへのアクセス時か、外からの`/api/cron/run`で同じ処理を動かします。

#### バックアップ

webのイメージにはDBをダンプする道具がないので、dbコンテナの`mariadb-dump`を使い、EC2のcronから1日1回動かします。

```bash
docker compose -f compose.prod.yml exec -T db sh -c 'exec mariadb-dump --single-transaction -ufbp -p"$MARIADB_PASSWORD" fbp' | gzip > backup/fbp-$(date +%F).sql.gz
```

- 同じEC2の中だけに置くと、インスタンスが壊れたときにデータを失うので、EC2の外にも送ります。送り先（S3など）は6章の確認が済んだら決めます
- 送り先が決まるまでは、運営が週に1回、ダンプを手元にコピーします。個人情報が入るので、リポジトリや共有フォルダには置きません
- 付箋のスクリーンショット（`uploads`のボリューム）も同じ日に固めて送ります
- 戻せるかを、公開の前に1度、手元のDBで確かめます

## 6. EC2について確認が必要なこと

| 項目 | なぜ必要か | 確認先 |
| --- | --- | --- |
| セキュリティグループで80と443を開けてよいか | 学外から使うため | 中村先生 |
| 固定のIPアドレス（Elastic IP） | 止めて起動し直すとIPが変わり、ドメインが外れる | 中村先生 |
| ドメイン | HTTPSの証明書を取るため。自分たちで用意するか、研究室のものを使うか | 中村先生・チーム |
| インスタンスの大きさと費用の注意 | PHP、MariaDB、workerを1台で動かすので、メモリ2GB以上が目安 | 中村先生 |
| 卒業後に接続の権限を次の代へ渡せるか | 続けるため | 中村先生 |
| バックアップの置き場所 | EC2が壊れてもデータを失わないため（S3など） | 中村先生 |
| SMTP（メール送信） | 通知メール。AWSはポート25の送信を制限している | チーム |
