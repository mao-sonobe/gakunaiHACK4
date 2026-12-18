# 09. セキュリティとプライバシー

## 1. 守るもの

| 対象 | 理由 |
| --- | --- |
| アカウント（メールアドレス、パスワード） | 個人情報 |
| 未解放のレビュー | 解放ルールが崩れるとプロダクトが成り立たない |
| 作品を使う人の行動ログ | 本人の同意の範囲でしか使えない |
| APIキー（Claude、GitHub、SMTP） | 漏れると費用がかかる、悪用される |
| EC2（SSHの鍵、AWSの権限、Elastic IP） | 研究室のAWSなので、乗っ取られると費用や迷惑がかかる |

## 2. 認証とセッション

- パスワードは`password_hash(PASSWORD_DEFAULT)`で保存し、`password_verify`で確かめる。ログイン時に`password_needs_rehash`を見る
- セッションIDはログイン時に作り直す（`session_regenerate_id(true)`）
- Cookie：`fbp_sid`、`HttpOnly`、`Secure`、`SameSite=Lax`、パスは設置パスだけ
- セッションの有効期限：最後の操作から14日
- メール確認、パスワード再設定、招待のトークンは32バイトの乱数で、DBにはSHA-256だけを保存する。有効期限はそれぞれ24時間、1時間、7日。使ったら無効にする

### 2.1 GoogleとGitHubのログイン

- 認可コードの流れに、`state`、`nonce`（Google）、PKCE（S256）を付ける。どれもセッションに覚え、1回使ったら消す。10分で切れる
- 受け取るのは、名前とメールアドレスとIDだけ。GoogleやGitHubのトークンは保存しない。GitHubのリポジトリの権限は求めない
- 人を見分けるのは、メールアドレスではなく、サービスの中でのID（`user_identities.subject`）
- 同じメールアドレスのアカウントがもうあるとき：
  - サービスがメールの持ち主を保証しているときだけ、そのアカウントにつなぐ。保証していると扱うのは、Googleの`gmail.com`と組織のアカウント（`hd`付き）だけ。GitHubの確認済みのアドレスは、卒業などで使えなくなっても残るので、保証とは扱わない。GitHubは、ログインしてからマイページでつなぐ
  - つなぐ先のアカウントがメールを確かめていないときは、他人が先に作ったものかもしれないので、前のパスワード、セッション、MCPのトークンをすべて使えなくし、つないであったGoogleやGitHubも外してから渡す（`users.auth_version`を増やす）
  - つなぐ先が承認待ちで、保証されたアドレスが大学のドメインなら「学内」にする
  - 運営のアカウントには自動でつながない。パスワードでログインしてから、マイページでつなぐ
- メールの持ち主を保証できない大学のアドレス（GitHubで登録したときなど）は、「学内」ではなく承認待ちにする
- クライアントIDと秘密は`config.php`に置く

## 3. Webの基本的な対策

| 脅威 | 対策 |
| --- | --- |
| SQLインジェクション | すべてPDOのプリペアドステートメント。`PDO::ATTR_EMULATE_PREPARES = false` |
| XSS | APIはJSONだけを返す。画面はReactが文字をエスケープする。Markdownは`DOMPurify`で消毒してから表示。`dangerouslySetInnerHTML`はMarkdown表示の1か所だけ |
| CSRF | 状態を変えるAPIは`X-CSRF-Token`ヘッダーを確認。Cookieは`SameSite=Lax` |
| クリックジャッキング | `X-Frame-Options: DENY`、`Content-Security-Policy: frame-ancestors 'none'`（プラットフォームの画面） |
| オープンリダイレクト | ログイン後の戻り先は、設置パスの中の相対パスだけ許す |
| 総当たり | ログインの回数制限（[08_business_rules.md](08_business_rules.md)） |
| ファイルアップロード | 拡張子ではなく中身（`finfo`）で画像か確かめる。GDまたはImagickで読み直して保存し直す（メタデータとスクリプトを落とす）。保存先は公開ディレクトリの外で、PHPを通して返す |
| 情報漏れ | 本番では`display_errors = Off`。エラーの詳細はログだけ。404と403を区別しないところ（未解放のレビューなど）はどちらも404 |
| 依存ライブラリ | `npm audit`と`composer audit`を月1回。GitHubのDependabotを有効にする |

### セキュリティヘッダー（.htaccess）

```apache
Header always set Strict-Transport-Security "max-age=31536000"
Header always set X-Content-Type-Options "nosniff"
Header always set Referrer-Policy "strict-origin-when-cross-origin"
Header always set X-Frame-Options "DENY"
Header always set Content-Security-Policy "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-src https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
```

`widget.js`と`/api/widget/*`には、上の`X-Frame-Options`とCSPを付けません（他のサイトから読み込まれるため）。

## 4. 権限のチェック

- 作者だけの操作は、`project_members`にそのユーザーがいるかを毎回DBで確かめます。画面の表示だけに頼りません
- レビューの中身を返すときは、必ず解放判定の関数（`UnlockService::canRead(user, review)`）を通します。レビューを返すAPIはこの関数を通らないと書けない形にします（[11_dev_guide.md](11_dev_guide.md)）
- 運営だけの操作は`/api/admin/*`にまとめ、ルーターの段階で`role = admin`を確かめます

## 5. ウィジェットまわり

| 脅威 | 対策 |
| --- | --- |
| 他人の作品になりすましてログを送る | `widget_key`と`Origin`ヘッダーの組み合わせが`project_origins`にあるときだけ受け付ける |
| `widget_key`を盗まれる | `widget_key`は公開されてよい値として扱い、できることを「その作品へのログの送信」に限る。作者はキーを作り直せる |
| レビュー用トークンを盗まれる | トークンはURLから即座に消す。有効期限は発行から15分、使い始めてから3時間。1つのレビュー下書きにしか使えない |
| ログを大量に送られる | オリジンごとの回数制限。1リクエスト50件まで。1セッション500件まで |
| 付箋のコメントにスクリプト | 保存はそのまま、表示はReactがエスケープ |
| ウィジェットが作品を壊す | すべての処理を`try/catch`で包み、エラーを外に出さない |

## 6. 外部サービスとAPIキー

- APIキーは`config/config.php`（Gitに入れない）にだけ書きます。リポジトリには`config.sample.php`を置きます
- GitHubのトークンは「公開リポジトリの読み取り」だけの権限にします
- Claude APIに送るのは、作品の情報、解放済みのレビュー（名前を除く）、行動ログの集計、公開リポジトリのファイルだけです
- Claude APIの利用上限金額を、Anthropicのコンソールでも設定します
- 作品のサムネイルを取るために、サーバーから作品のページ、GitHub、READMEの画像を読みに行きます。`https://`だけ、公開されたIPアドレスだけにつなぎ、リダイレクトのたびに確かめ直します。受け取る大きさと時間に上限を設け、画像はGDで読み直してから保存します（[04_api.md](04_api.md)の`POST /projects/{slug}/thumbnail`）

## 7. 公開リポジトリに上げないもの

このリポジトリは公開する可能性があるので、次のものは入れません。

- `config/config.php`、`.env`、APIキー、パスワード
- サーバーのホスト名、ユーザー名、パス（READMEには`<server>`のように書く）
- 本物のユーザーのデータ、DBのダンプ
- 行動ログのサンプルに本物のデータを使わない

`.gitignore`で防ぎ、コミットの前に`git diff --staged`で確かめます。

## 8. プライバシー

### 8.1 行動ログ

| 方針 | 内容 |
| --- | --- |
| 知らせる | 作品を初めて開いたとき、記録していることと内容を表示する（W-01） |
| 選べる | 「記録しない」を選べる。選んだらそのブラウザでは記録しない |
| 最小限 | 入力の中身、キー入力、パスワード、URLのクエリ、IPアドレス、ユーザーエージェントは保存しない |
| 誰と結びつけるか | 普通の利用者は誰か分からない（ランダムなID）。レビュー中の人だけ、本人の同意を得てレビューと結びつける |
| 期間 | 生データは180日で消す。集計は残す |
| 見られる人 | その作品の作者と運営だけ |

### 8.2 プライバシーポリシーに書くこと

- 集める情報：アカウント情報、レビュー、付箋とスクリーンショット、行動ログ
- 使い道：プラットフォームの提供、作品の改善、運営の分析（個人が分からない形）、研究や発表（個人が分からない形の集計だけ）
- AIへの送信：改善提案のために、解放済みのレビューと集計をAnthropicのAPIに送ること
- 保存期間、削除の依頼の方法、問い合わせ先

### 8.3 スクリーンショット

- 付箋を貼るときに撮るのは、見えている範囲だけです
- 入力欄の中身は塗りつぶしてから撮ります（スクリプトを入れた作品だけ）
- スクリプトのない作品では、レビュアーが「このタブを共有」を許可したときだけ撮ります。塗りつぶせないので、送る前に写真を見せます。別のタブや画面全体を選んだときは、撮らずに止めます
- 作者は`data-fbp-ignore`で、撮られたくない部分を指定できます
- スクリーンショットは作品の作者と、レビューを書いた本人だけが見られます
