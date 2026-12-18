# 本番の自動デプロイ

mainにマージされると、次の順で本番に出ます（[docs/02_architecture.md](../docs/02_architecture.md)の5.2）。

1. CI（`.github/workflows/ci.yml`）が通る
2. `.github/workflows/image.yml` が本番用のイメージを作り、GHCR（`ghcr.io/mao-sonobe/gakunaihack4`）に `latest` とコミット番号で置く
3. EC2のタイマーが5分おきに `ops/auto-deploy.sh` を動かし、新しいイメージがあれば、DBの控えを取ってから入れ替える。DBの更新と状態確認が失敗したら、前の版に戻す

EC2の鍵はGitHubに預けません。GitHubはイメージを置くだけで、取りに行くのはEC2です。

## EC2に置く（一度だけ）

`~/fbp`（`compose.prod.yml`、`.env`、`server/config/config.php` がある場所）で行います。

```bash
mkdir -p ~/fbp/ops
curl -fsSL https://raw.githubusercontent.com/mao-sonobe/gakunaiHACK4/main/ops/auto-deploy.sh -o ~/fbp/ops/auto-deploy.sh
chmod 700 ~/fbp/ops/auto-deploy.sh
for f in fbp-auto-deploy.service fbp-auto-deploy.timer; do
  curl -fsSL https://raw.githubusercontent.com/mao-sonobe/gakunaiHACK4/main/ops/$f | sed "s/__USER__/$USER/g" | sudo tee /etc/systemd/system/$f >/dev/null
done
sudo systemctl daemon-reload
sudo systemctl enable --now fbp-auto-deploy.timer
```

GHCRのイメージが非公開のときは、`read:packages` だけのトークンで `docker login ghcr.io` を一度しておきます（公開なら要りません）。

## 見る・止める

- 記録：`~/fbp/auto-deploy.log`、`journalctl -u fbp-auto-deploy`
- 次に動く時刻：`systemctl list-timers fbp-auto-deploy.timer`
- 止める：`sudo systemctl disable --now fbp-auto-deploy.timer`
- 手で今すぐ：`sudo systemctl start fbp-auto-deploy.service`
- 戻す：`docker tag fbp-app:previous fbp-app:latest` のあと `docker compose -f compose.prod.yml up -d --no-build`。DBは `~/fbp-backup/` の控えから戻す（DBの更新は自動では戻らない）
- 失敗したイメージは `~/fbp/.auto-deploy-failed` に記録し、同じものは試し直さない。直したコミットがマージされれば、そのイメージで試す

`ops/auto-deploy.sh` 自体を変えたときは、上の `curl` でEC2の分も置き直します。
