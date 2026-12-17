# 06. ウィジェット設計（widget.js）

作者が自分の作品に埋め込むスクリプトです。付箋を貼る機能と、行動ログを取る機能を持ちます。

## 1. なぜスクリプトを埋め込む形にするか

作品はプラットフォームのサーバーとは別の場所にデプロイされています。プラットフォームから作品をリンクで開くだけでは、他のサイトの画面の上に付箋を重ねられません（ブラウザの同一オリジンポリシーのため）。

ほかの案と比べた結果は次のとおりです。

| 案 | できること | 問題 |
| --- | --- | --- |
| リンクで開くだけ | 作品を使える | 付箋も行動ログも取れない |
| iframeで作品を埋め込む | 作品をプラットフォーム内に表示できる | 中の画面には触れない。作品側が埋め込みを禁止していると表示もできない |
| GitHubのコードを受け取ってプラットフォームのサーバーで動かす | 何でもできる | PHPへの変換が必要。サーバーの設定が要る機能は動かない。他人のコードを動かす危険 |
| ブラウザ拡張機能 | 作品を変えずに使える | レビュアー全員が拡張機能を入れる必要がある。スマートフォンで使えない |
| **スクリプトを埋め込む（採用）** | 作品の画面上で付箋と行動ログが取れる | 作者が1行足してデプロイし直す手間がある |

作者の手間は1行だけなので、この案にします。

## 2. 埋め込み方

```html
<script async src="https://<platform>/widget.js" data-fbp-key="<widget_key>"></script>
```

| 作品の種類 | 置き場所 |
| --- | --- |
| 素のHTML | `</body>`の直前 |
| Vite（React、Vue） | `index.html`の`</body>`の直前 |
| Next.js（App Router） | `app/layout.tsx`で`next/script`の`strategy="afterInteractive"` |
| Next.js（Pages Router） | `pages/_document.tsx` |
| Streamlit | 対応しない（`components.html`の中はiframeになるため）。フォームでレビューしてもらう |

任意の属性：

| 属性 | 既定 | 説明 |
| --- | --- | --- |
| `data-fbp-tracking` | `on` | `off`で行動ログを取らない |
| `data-fbp-consent` | `banner` | `none`にすると同意表示を出さない（作品側で同意を取っている場合だけ） |
| `data-fbp-spa` | `auto` | SPAの画面遷移を拾うか |

## 3. 構成

```
widget/
├── src/
│   ├── index.ts          # 入口。設定を読み、各機能を起動する
│   ├── config.ts         # data-属性の読み取り
│   ├── api.ts            # プラットフォームへの送信（fetch、sendBeacon）
│   ├── session.ts        # session_uid、レビュー用トークンの管理
│   ├── consent.ts        # 同意表示（W-01）
│   ├── tracker/
│   │   ├── router.ts     # 画面遷移の検知（pushState、popstate、hashchange）
│   │   ├── clicks.ts     # クリック・タップ
│   │   ├── scroll.ts     # スクロール量
│   │   ├── visibility.ts # 離脱と滞在時間
│   │   └── queue.ts      # 送信待ちのキュー
│   ├── review/
│   │   ├── bar.ts        # レビューバー（W-02）
│   │   ├── pinMode.ts    # 付箋モード（W-03）
│   │   ├── selector.ts   # CSSセレクターを作る
│   │   └── screenshot.ts # html2canvas を遅れて読み込む
│   ├── ui/
│   │   ├── shadow.ts     # Shadow DOMの土台
│   │   └── styles.css    # ウィジェットのCSS（Shadow DOMの中だけで効く）
│   └── util/
│       ├── privacy.ts    # 記録してはいけない要素の判定
│       └── time.ts
├── tests/
├── esbuild.config.mjs
└── package.json
```

ビルドすると`server/public/widget.js`（1ファイル、圧縮後30KB以下）と、遅れて読み込む`server/public/widget-shot.js`（html2canvasを含む）ができます。

## 4. 起動の流れ

```mermaid
flowchart TD
  A[widget.js 読み込み] --> B{data-fbp-key あり?}
  B -- なし --> Z[何もしない]
  B -- あり --> C[URLの fbp_t を読む]
  C --> D{fbp_t あり?}
  D -- あり --> E[sessionStorage に保存し<br>URLから fbp_t を消す history.replaceState]
  D -- なし --> F[sessionStorage にトークンがあるか確認]
  E --> G[POST /widget/session]
  F --> G
  G --> H{tracking: true?}
  H -- yes --> I{同意済み? レビュー中?}
  I -- レビュー中 --> J[記録開始]
  I -- 同意済み --> J
  I -- まだ --> K[同意表示 W-01] --> L{OK?}
  L -- OK --> J
  L -- 記録しない --> M[記録しない]
  G --> N{review あり?}
  N -- yes --> O[レビューバー W-02 を出す]
```

- `fbp_t`はURLから消してから処理します。そのURLを他の人と共有しても、トークンが漏れないようにするためです
- 通信に失敗しても作品の動きを止めないよう、ウィジェットのエラーはすべて内部で握りつぶし、`console.debug`にだけ出します

## 5. 行動ログ

### 5.1 取るもの

| 種類 | 取るタイミング | 中身 |
| --- | --- | --- |
| pageview | 最初の読み込み、SPAの画面遷移 | パス |
| click | `pointerdown`（タップを含む） | パス、要素のセレクター、画面に対する位置（0〜1） |
| scroll | スクロールが25%、50%、75%、100%を初めて超えたとき | パス、深さ |
| leave | 画面遷移の直前、タブを閉じる・隠すとき（隠れてから次に見えるまでに1回だけ） | パス、その画面が見えていた時間 |
| error | `window.onerror`（任意、作者がオンにしたとき） | パス、エラーの種類だけ（メッセージは送らない） |

タブを隠して戻ってきたときは、`pageview`は出し直さず、戻ったときから滞在時間を数え直します。1つの画面で`leave`が何回か出ることがあるので、集計するときは、セッションと画面ごとに`duration_ms`を足してから平均します。

### 5.2 取らないもの

- 入力欄（`input`、`textarea`、`select`、`contenteditable`）の中身
- キー入力
- `type="password"`の要素とその周り
- `data-fbp-ignore`属性が付いた要素とその子孫でのクリック（作者が個人情報の多い画面に付ける）
- URLのクエリとハッシュ（トークンや検索語が入ることがあるため）
- IPアドレス、ユーザーエージェントの生の値（サーバー側でも保存しない）

### 5.3 送り方

- イベントはキューにためて、5秒ごと、または20件たまったら`POST /widget/events`で送ります
- ページを離れるときは`navigator.sendBeacon`で残りを送ります
- 1セッションで500件を超えたら、それ以降は記録しません
- 送信に失敗したら1回だけ再送し、それも失敗したら捨てます（作品を重くしないことを優先）

### 5.4 SPAの画面遷移

`history.pushState`と`history.replaceState`を包んで、呼ばれたらパスの変化を見ます。`popstate`と`hashchange`も見ます。パスが変わったら、前の画面の`leave`と新しい画面の`pageview`を記録します。

### 5.5 セレクターの作り方

クリックした要素から上にたどり、次の順で決めます。

1. `id`があればそれを使って終わる（ただし数字だけの`id`や、ランダムに見える`id`は使わない）
2. `data-testid`、`data-fbp-id`、`name`、`aria-label`があれば使う
3. タグ名＋意味のありそうなクラス（`css-1x2y3z`のような自動生成のクラスは除く）
4. それでも決まらなければ`:nth-of-type()`
5. 最大5階層まで。`body`に着いたら終わる

付箋はセレクターがずれても場所が分かるよう、ページ全体での座標と画面サイズも一緒に保存します。

## 6. 付箋

### 6.1 流れ

1. レビューバーの「付箋を貼る」で付箋モードに入る
2. `pointermove`でカーソルの下の要素を探し、Shadow DOMの中の枠で囲む
3. クリックを`capture`で横取りし（`preventDefault`、`stopPropagation`）、作品側の処理を動かさない
4. クリックした場所に番号の丸と入力欄を出す
5. 保存すると`POST /widget/pins`、成功したらスクリーンショットを撮る
6. `widget-shot.js`を読み込み、`html2canvas`で見えている範囲を撮る。幅1280pxに縮小し、JPEG（品質0.7）で`POST /widget/pins/{id}/screenshot`
7. 撮影は10秒を超えたら止める。作品の画像1枚の読み込みは2秒で打ち切り、読めない画像は飛ばす。スクリーンショットなしでも付箋は残る。送信中はレビューバーに「送信中…」を出し、その間にページを離れようとしたら知らせる（#2の試作では、画像の多い作品で撮影に約8秒かかり、3秒の上限では送れなかった）

### 6.2 スクリーンショットの注意

- `html2canvas`は他のオリジンの画像や一部のCSSを正しく描けないことがあります。完全な見た目は保証しません
- 撮る前に、入力欄の中身を`●`で塗りつぶした状態で撮ります
- `data-fbp-ignore`の要素は灰色で塗りつぶします

### 6.3 レビューを仕上げる

「レビューを仕上げる」を押すと、`return_url`（プラットフォームのS-09）を新しいタブで開きます。作品のタブはそのまま残すので、続けて付箋を足せます。

## 7. 見た目

- すべての要素はShadow DOMの中に作り、作品のCSSと混ざらないようにします
- `z-index`は`2147483000`
- 色はプラットフォームと同じ。ダークモードの作品でも見えるよう、白い背景に影を付ける
- スマートフォンでは画面下に全幅のバーにする

## 8. 作品側への影響を小さくする

- `async`で読み込み、作品の表示を止めない
- 起動処理は`requestIdleCallback`（なければ`setTimeout`）の中で行う
- イベントは`passive: true`で登録する
- `MutationObserver`は使わない
- グローバル変数は`window.__FBP__`の1つだけ

## 9. テスト

- Vitest＋jsdom：セレクターの生成、プライバシー判定、キュー、パスの正規化
- Playwright：サンプル作品（`widget/examples/`のVite製の小さなアプリ）に埋め込み、付箋を貼る、画面遷移の記録、トークンがURLから消えること
- 手動：Chrome、Safari（iPhone）、Android Chromeで付箋を貼れるか
