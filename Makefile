# よく使うコマンド（CLAUDE.md）。PHP はコンテナの中で動かす
APP = docker compose exec -T app

.PHONY: up down install migrate seed test build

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

test:
	$(APP) env FBP_TEST_DB=1 vendor/bin/phpunit
	if [ -d widget ]; then cd widget && npm test; fi

build:
	cd widget && npm ci && npm run build
