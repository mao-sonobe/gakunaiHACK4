# gakunaiHACK4

学内で作った作品を持ち寄って、使ってフィードバックを送り合うプラットフォームです（第4回学内ハッカソン）。名前はまだ決まっていません。

ハッカソンで作った作品は、そのあとほとんど継続開発されていません。作品を実際に使って意見をくれる人がいないからです。学内のハッカソンは、参加者が同じコミュニティにいるので、終わったあともフィードバックを送り合えます。このプラットフォームは、その機会を生かして、作って終わりにせず改善のサイクルまで回せるようにします。

## できること

- 作品を登録する（デプロイ先URL、GitHubリポジトリ）
- 作品の画面の上に付箋を貼ってレビューする
- レビューを書くと、自分の作品に届いたレビューが読めるようになる
- 作品を使った人の行動データと、レビューと、GitHubの中身から、AIが改善の候補と手順を出す
- 直したら更新ログを書き、レビューしてくれた人に知らせる

## 設計書

[docs/00_overview.md](docs/00_overview.md)から読んでください。だれが何を担当しているかは[docs/13_roles.md](docs/13_roles.md)にあります。

## 開発

[docs/11_dev_guide.md](docs/11_dev_guide.md)を見てください。

```bash
cp server/config/config.sample.php server/config/config.php
docker compose up -d
make install                 # PHPのライブラリ（composer install）
make migrate && make seed
curl localhost:8080/api/health   # {"data":{"ok":true,...}} が返れば動いている
```

## デプロイ

EC2でDocker Composeを動かします。手順は[docs/02_architecture.md](docs/02_architecture.md)の5.2です。
