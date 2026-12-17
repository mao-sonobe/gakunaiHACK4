# 11. 開発ガイド

## 1. ディレクトリ構成

```
gakunaiHACK4/
├── CLAUDE.md                 # Claudeで作業するときの決まり
├── README.md
├── docs/                     # 設計書（このフォルダ）
├── server/                   # PHP（web、worker、schedulerのコンテナで動く）
│   ├── public/               # 公開ディレクトリになる
│   │   ├── index.php         # /api/* の入口
│   │   ├── .htaccess
│   │   ├── index.html        # ← web のビルド結果（Gitに入れない）
│   │   ├── assets/           # ← web のビルド結果（Gitに入れない）
│   │   └── widget.js         # ← widget のビルド結果（Gitに入れない）
│   ├── src/
│   │   ├── Http/             # Router, Request, Response, Middleware
│   │   ├── Controller/       # 1エンドポイント群につき1クラス
│   │   ├── Service/          # 業務ロジック（UnlockService, ReviewService, AiService ...）
│   │   ├── Repository/       # SQLはここにだけ書く
│   │   ├── Domain/           # 値オブジェクト、列挙
│   │   ├── External/         # GitHubClient, ClaudeClient, Mailer
│   │   ├── Job/              # 定期処理
│   │   └── Support/          # Db, Config, Clock, Validator, Logger
│   ├── config/
│   │   ├── config.sample.php # 見本（Gitに入れる）
│   │   └── config.php        # 本物（Gitに入れない）
│   ├── migrations/           # 0001_init.sql ...
│   ├── bin/                  # migrate.php, cron.php, seed.php
│   ├── storage/              # uploads/, logs/, cache/（Gitに入れない）
│   ├── tests/                # PHPUnit
│   └── composer.json
├── web/                      # React + TypeScript + Vite
│   ├── src/
│   │   ├── app/              # ルーティング、レイアウト
│   │   ├── pages/            # 画面（S-01 など）ごとに1フォルダ
│   │   ├── components/       # 共通の部品
│   │   ├── features/         # reviews, projects, unlock など機能ごとの部品とフック
│   │   ├── api/              # APIクライアントと型
│   │   └── lib/
│   ├── tests/
│   └── vite.config.ts
├── widget/                   # 埋め込みスクリプト（06_widget.md）
├── analysis/                 # Python の分析ノートブック
├── docker/                   # ローカル開発用
├── docker-compose.yml
└── Makefile
```

## 2. ローカルの開発環境

### 2.1 必要なもの

- Docker Desktop
- Node.js 20以上
- （PHPを手元で直接動かすなら）PHP 8.2、Composer

### 2.2 起動

```bash
cp server/config/config.sample.php server/config/config.php   # 値を埋める
docker compose up -d          # php:8.2-apache（:8080）とmariadb:10.6（ホストには出さない。コンテナからdb:3306）
make migrate                  # マイグレーション
make seed                     # タグ、運営アカウント、サンプル作品
cd web && npm install && npm run dev       # :5173、/api は :8080 に転送
cd widget && npm install && npm run dev    # :5174、examples/ のサンプル作品で確認
```

`web`のVite開発サーバーは`/api`を`http://localhost:8080`に転送します（`vite.config.ts`の`server.proxy`）。

### 2.2.1 GoogleとGitHubのログインを使うとき

IDと秘密を`server/config/config.php`の`oauth`に入れると、ログイン画面にボタンが出ます。入れなければ、メールアドレスとパスワードだけで動きます。

- Google：Google Cloudの「APIとサービス」→「認証情報」→「OAuthクライアントID」→ウェブアプリケーション。承認済みのリダイレクトURIに`<app.url>/api/auth/google/callback`
- GitHub：Settings →「Developer settings」→「OAuth Apps」→「New OAuth App」。Authorization callback URLに`<app.url>/api/auth/github/callback`

`app.url`は、ブラウザで開くときのURLと同じにします。

### 2.3 本番に合わせる

- 手元は`docker/php/Dockerfile`（ソースをマウントする）、本番（EC2）は`docker/php/Dockerfile.prod`（ソースをイメージに入れる）を使います。PHPのバージョンと拡張はそろえます
- PHPの拡張は一般的なもの（`pdo_mysql`、`mbstring`、`gd`、`curl`、`json`、`fileinfo`）だけにします。共用サーバーに移すことになっても動くようにするためです

## 3. コーディング規約

### 3.1 共通

- 名前は英語、コメントと画面の文言は日本語
- 1つの関数は1つのことをする。50行を超えたら分けることを考える
- 設定値（制限回数、文字数など）はコードに直接書かず、`settings`か`config.php`から読む
- 時刻は`Clock`を通して取る（テストで時刻を固定するため）

### 3.2 PHP

- `declare(strict_types=1);`をすべてのファイルの先頭に書く
- PSR-12に従う。名前空間は`Fbp\`
- Composerが使えない場合に備え、オートローダーは自前の`spl_autoload_register`も用意する
- SQLは`Repository`の中だけに書く。必ずプリペアドステートメント
- コントローラーは「入力の検証→サービスを呼ぶ→レスポンスを返す」だけ
- レビューの本文を返すときは`ReviewPresenter`を必ず通す。`ReviewPresenter`の中で`UnlockService::canRead()`を呼ぶ。コントローラーからレビューの配列を直接返さない
- 例外は`Fbp\Http\HttpException`（コードとメッセージ付き）を投げ、入口でJSONにする
- 静的解析：PHPStan（レベル6）

### 3.3 TypeScript（web、widget）

- `strict: true`
- APIの型は`web/src/api/types.ts`に、[04_api.md](04_api.md)と同じ名前で書く
- 画面の状態は、サーバーのデータはTanStack Query、画面だけの状態は`useState`
- コンポーネントは関数で書く。1ファイル1コンポーネント
- ESLint＋Prettier
- `widget`は依存ライブラリを入れない（html2canvasだけ例外で、別ファイルにする）

### 3.4 CSS

- Tailwind CSS。色、余白、文字の大きさは`tailwind.config.ts`のテーマにまとめた値だけを使う
- ウィジェットはTailwindを使わず、Shadow DOMの中の素のCSSにする

## 4. Gitの運用

Issueの書き方と、作業を始める前にすることは[CONTRIBUTING.md](../CONTRIBUTING.md)にあります。

- `main`には直接コミットしない。作業は必ずブランチを切る
- ブランチ名：`feat/<内容>`、`fix/<内容>`、`docs/<内容>`、`chore/<内容>`（例：`feat/review-unlock`）
- コミットメッセージ：日本語でよい。1行目に何をしたか（例：`レビューの解放判定を追加`）
- プルリクエストを出して、1人以上が見てからマージする。Claudeの`code-review`も使う
- Claudeは、指示があるまでコミットしない（先に差分を見るため）
- 公開してまずいもの（[09_security_privacy.md](09_security_privacy.md)の7章）は入れない

## 5. テスト

| 層 | 道具 | 必ず書くもの |
| --- | --- | --- |
| PHP | PHPUnit | `UnlockService`（[08_business_rules.md](08_business_rules.md)の1.7の表をそのままテストにする）、`ReviewService::submit`、検証、権限チェック、ウィジェットの受け付け（オリジン、回数制限） |
| web | Vitest＋Testing Library | 解放状態による表示の違い、フォームの検証、自動保存 |
| widget | Vitest＋jsdom | セレクター生成、プライバシー判定、キュー |
| E2E | Playwright | 登録→作品登録→別ユーザーでレビュー→作者がレビューを読む、ウィジェットで付箋を貼る |

- PHPのテストはテスト用のDB（Dockerの別データベース）を使う。テストごとにトランザクションで戻す
- `make test`で全部を流す

## 6. ビルドとデプロイ

```bash
make build    # webとwidgetをビルドし、server/public/に入れる（手元で確かめるとき）
```

本番では、`docker/php/Dockerfile.prod`の中で同じビルドをします。サーバーに`dist/`を送る必要はありません。共用サーバーに移すときは、`server/`をSFTPで上げ、`public/`だけを公開ディレクトリに、ほか（`src`、`migrations`、`bin`、`vendor`、`config`、`storage`）はその外に置きます。

デプロイの手順は[02_architecture.md](02_architecture.md)の5.2です。EC2の条件（6章）が分かったら`README.md`に詳しく書きます。

## 7. ログ

- `storage/logs/app-YYYY-MM-DD.log`に1行1JSONで書く（時刻、レベル、リクエストID、メッセージ、文脈）
- 個人情報（メールアドレス、レビューの本文）はログに書かない
- 30日より古いログは定期処理で消す
