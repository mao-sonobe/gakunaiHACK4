#!/bin/bash
# 本番（EC2）で数分おきに動かす：GHCRに新しいイメージがあれば入れ替える（docs/02_architecture.mdの5.2）
# 動かし方は ops/README.md。systemdのタイマー（ops/fbp-auto-deploy.timer）から呼ぶ
#
# 1. イメージを取ってくる。今動いているものと同じなら何もしない
# 2. DBの控えを取り、今のイメージを fbp-app:previous に残す
# 3. 同じコミットの compose.prod.yml と Caddyfile を取ってきて、起動し直す
# 4. DBの更新（bin/migrate.php）を流し、状態確認（/api/health）をする
# 5. どちらかが失敗したら、前のイメージと設定に戻す（DBの更新は戻らないので、控えから戻すかは人が決める）
set -euo pipefail

IMAGE=${IMAGE:-ghcr.io/mao-sonobe/gakunaihack4:latest}
REPO=${REPO:-mao-sonobe/gakunaiHACK4}
APP_DIR=${APP_DIR:-$HOME/fbp}
BACKUP_DIR=${BACKUP_DIR:-$HOME/fbp-backup}
KEEP_DAYS=${KEEP_DAYS:-14}
LOG=${LOG:-$APP_DIR/auto-deploy.log}
# 入れ替えに失敗したイメージ。同じものを何度も試さない（次のコミットのイメージが来たら試す）
FAILED=$APP_DIR/.auto-deploy-failed
DC="docker compose -f compose.prod.yml"

log() { echo "$(date '+%F %T') $*" | tee -a "$LOG"; }

# 前の回がまだ動いていたら、今回は飛ばす
exec 9>"/tmp/fbp-auto-deploy.lock"
flock -n 9 || exit 0
cd "$APP_DIR"

docker pull -q "$IMAGE" >/dev/null
new=$(docker image inspect -f '{{.Id}}' "$IMAGE")
cur=$(docker image inspect -f '{{.Id}}' fbp-app:latest 2>/dev/null || true)
[ "$new" = "$cur" ] && exit 0
[ -f "$FAILED" ] && [ "$(cat "$FAILED")" = "$new" ] && exit 0

rev=$(docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE")
[[ "$rev" =~ ^[0-9a-f]{40}$ ]] || { log "イメージにコミットのラベルがないので止める"; exit 1; }
log "新しいイメージ ${rev:0:7} を入れる"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
raw="https://raw.githubusercontent.com/$REPO/$rev"
curl -fsSL "$raw/compose.prod.yml" -o "$tmp/compose.prod.yml"
curl -fsSL "$raw/docker/caddy/Caddyfile" -o "$tmp/Caddyfile"

mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
$DC exec -T db sh -c 'mariadb-dump --single-transaction -uroot -p"$MARIADB_ROOT_PASSWORD" --all-databases 2>/dev/null' \
  | gzip > "$BACKUP_DIR/before-$(date +%Y%m%d%H%M).sql.gz"
find "$BACKUP_DIR" -name 'before-*.sql.gz' -mtime +"$KEEP_DAYS" -delete

[ -n "$cur" ] && docker tag fbp-app:latest fbp-app:previous
cp compose.prod.yml "$tmp/compose.prod.yml.old"
cp docker/caddy/Caddyfile "$tmp/Caddyfile.old"
cp "$tmp/compose.prod.yml" compose.prod.yml
cp "$tmp/Caddyfile" docker/caddy/Caddyfile
docker tag "$IMAGE" fbp-app:latest
$DC up -d --no-build --remove-orphans >/dev/null 2>&1
sleep 10

healthy() {
  $DC exec -T web php -r '$b = @file_get_contents("http://localhost/api/health"); exit(is_string($b) && str_contains($b, "\"ok\":true") ? 0 : 1);'
}

if $DC exec -T web php bin/migrate.php >>"$LOG" 2>&1 && healthy; then
  rm -f "$FAILED"
  docker image prune -f >/dev/null
  log "入れ替えました ${rev:0:7}"
  exit 0
fi

log "失敗したので前の版に戻す（${rev:0:7}）"
echo "$new" > "$FAILED"
if [ -n "$cur" ]; then
  docker tag fbp-app:previous fbp-app:latest
  cp "$tmp/compose.prod.yml.old" compose.prod.yml
  cp "$tmp/Caddyfile.old" docker/caddy/Caddyfile
  $DC up -d --no-build --remove-orphans >/dev/null 2>&1
fi
exit 1
