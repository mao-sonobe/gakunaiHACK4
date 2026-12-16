# ウィジェットの試作（#2）

別のオリジンの作品に`<script>`を1行入れて、付箋の位置とスクリーンショットをPHPのサーバーに送れるかを確かめるための試作です。本体（`server/`）ができたら消します。

## 動かし方

どれもリポジトリの直下で実行します。2つ目と3つ目は動き続けるので、別のターミナルで動かします。

```bash
(cd widget && npm install && npm run build)          # server/public/widget.jsとwidget-shot.jsができる
docker run --rm -p 8080:8080 -v "$PWD":/app -w /app php:8.2-cli \
  php -S 0.0.0.0:8080 poc/widget-receiver/router.php
(cd widget/examples && npm install && npm run dev)   # サンプル作品（:5174）
```

1. `http://localhost:8080/poc/start`を開く（「使ってレビューする」の代わり。レビュー下書きとトークンを作り、作品を開く）
2. 作品の右下のレビューバーで「付箋を貼る」→ 場所をクリック → コメントを書いて保存
3. 「レビューを仕上げる」で、付箋とスクリーンショットの一覧（`/poc/reviews/{id}`）が開く

データは`poc/widget-receiver/data/`のSQLiteと画像に入ります（Gitには入れません）。

## 確かめられたこと

| 項目 | 結果 |
| --- | --- |
| 別オリジン（:5174）から`widget.js`を読み込み、`/widget/session`を呼べるか | できた。CORSのプリフライトも通る |
| レビュー用トークンをURLから消せるか | できた（`history.replaceState`） |
| 付箋モード中に作品の操作を止められるか | できた（ボタンを押しても作品側の処理は動かない） |
| 付箋の位置とコメントを送れるか | できた（201） |
| スクリーンショットを撮って送れるか | できた。React製の作品、別オリジンの画像（CORS対応のもの）も写った |
| 登録外のオリジン、違うキー、トークンなしを拒否できるか | できた（403） |
| ウィジェットの大きさ | `widget.js`は圧縮後約5KB（上限30KB）。html2canvasは`widget-shot.js`に分け、付箋モードに入ったときだけ読み込む |

## まだ確かめていないこと

- HTTPSの本物の環境（先生のサーバー、Vercelの作品）での動作。#1の回答待ち
- Safari（iPhone）、Android Chromeでのタップ
- CORS非対応の画像が多い作品のスクリーンショット（html2canvasでは空白になる）

## 設計書への提案

- `POST /widget/pins`に`scroll_xy`（貼ったときのスクロール位置）を足したい。スクリーンショットは見えている範囲を撮るので、画像の上に付箋の丸を正しく重ねるのに要る。`review_pins`にも`scroll_x`、`scroll_y`を足す
- `POST /widget/session`の本文に、レビュー用トークン`review_token`を入れることを明記したい（今の例には書かれていない）
