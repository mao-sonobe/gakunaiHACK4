# よく使うコマンド（CLAUDE.md）。PHPはコンテナの中で動かす
APP = docker compose exec -T app

.PHONY: up down install migrate seed seed-dev-widget test build ai-cost

up:
	docker compose up -d

down:
	docker compose down

install:
	$(APP) composer install --no-interaction

migrate:
	$(APP) php bin/migrate.php

seed:
	$(APP) php bin/seed.php

# ウィジェットを手元で試すためのサンプル作品（widget/examples、:5174）
seed-dev-widget:
	$(APP) php bin/seed-dev-widget.php

test:
	$(APP) env FBP_TEST_DB=1 vendor/bin/phpunit
	if [ -d widget ]; then cd widget && npm test; fi

build:
	cd widget && npm ci && npm run build

# 改善提案1回の費用を測る（docs/07_ai.mdの7章）。ARGS=--count でトークン数、ARGS=--send で実際に送る（料金がかかる）
ai-cost:
	$(APP) php bin/measure-ai-cost.php $(ARGS)
