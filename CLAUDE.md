# CLAUDE.md

このリポジトリで作業するときの決まりです。

## このプロダクト

学内で作った作品を持ち寄り、お互いに使ってフィードバックを送り合うプラットフォームです。目的と全体像は`docs/00_overview.md`を読んでください。設計書は`docs/`にあり、実装は設計書に合わせます。設計と違うことをしたくなったら、先に設計書を直す提案をしてください。

## 構成

- `server/`：PHP 8.1以上、フレームワークなし。本番はEC2の上のDocker Compose（proxy、web、worker、scheduler、db）。HTTPの処理は常駐なしでも動く作りを保ち、共用サーバーにも移せるようにする
- `web/`：React＋TypeScript＋Vite。ビルド結果は`server/public/`に入る
- `widget/`：作品に埋め込む`widget.js`。依存ライブラリなし、圧縮後30KB以下
- `analysis/`：Pythonの分析
- 詳しくは`docs/02_architecture.md`と`docs/11_dev_guide.md`

## 画面を直す依頼を受けたら（最初にすること）

`web/`の見た目、文言、配置、画面のコードを変える依頼では、コードを探す前に次の順で確かめる。小さな文言の変更でも省かない。

1. 頼んだ人の担当（A、B、C、共通）を、依頼か`CLAUDE.local.md`から知る。どちらにもなければ「画面のA、B、C、共通のどの担当ですか」とだけ聞いて止まる。直す画面から推測しない
2. `docs/14_screen_areas.md`の表で、直す画面がその担当のものか確かめる。違えば直さずに、どの担当の画面かを伝えて止まる
3. 合っていれば、`/edit-screen`の手順で進める

画面を変えない作業（読む、テスト、ビルド、サーバー側）では聞かない。

## 必ず守ること

- 作業は必ずブランチを切って行う。`main`に直接コミットしない
- 指示があるまでコミットしない。先に差分を見せる
- 公開してまずいもの（APIキー、`config.php`、`.env`、サーバーのホスト名、本物のユーザーデータ）をリポジトリに入れない
- レビューの本文を返すAPIは、必ず`ReviewPresenter`（中で`UnlockService::canRead()`）を通す。解放ルールが崩れるとプロダクトが成り立たない
- SQLは`server/src/Repository/`の中だけに、プリペアドステートメントで書く
- ウィジェットは入力欄の中身、キー入力、パスワード、URLのクエリを記録しない（`docs/06_widget.md`の5.2）
- AIにコードを書き換えさせる機能、GitHubに書き込む機能は作らない（`docs/07_ai.md`の1章）
- 設定値（回数制限、文字数など）はコードに直接書かず`settings`か`config.php`から読む

## よく使うコマンド

```bash
docker compose up -d
make migrate
make seed
make test
make build
```

## 文章

- 画面の文言とドキュメントは、です・ます調の平易な日本語
- 日本語と英数字の間にスペースを入れない
- 強調のためだけのかぎかっこは使わない

## 使えるスキル

- 担当の画面を直すとき、Figmaの変更をコードに入れるとき：`/edit-screen A 直したいこと`（このリポジトリの`.claude/skills/`）
- 画面のデザインを決めるとき：`frontend-design`
- 画面の見直し：`design:accessibility-review`、`design:ux-copy`、`design:design-critique`
- SQLと集計、分析：`data:sql-queries`、`data:statistical-analysis`
- 実装の進め方：`agentic-sdlc:planning-from-spec`、`agentic-sdlc:implementing-tasks`、`agentic-sdlc:testing-vitest`
- プルリクエストのレビュー：`code-review:code-review`
