<?php

declare(strict_types=1);

namespace Fbp\GitHub;

/** GitHub REST APIの読み取り（公開リポジトリだけ。docs/02_architecture.mdの外部サービス） */
interface GitHubClient
{
    /**
     * リポジトリの情報。見つからないか非公開ならnull。通信に失敗したらRuntimeException
     * @return array{private: bool, default_branch: string}|null
     */
    public function repo(string $owner, string $name): ?array;

    /**
     * 既定のブランチの、$since（ISO 8601）以降のコミット数と最新の日時。$sinceがnullなら全期間。空のリポジトリは0件
     * @return array{count: int, latest: ?string}
     */
    public function commits(string $owner, string $name, ?string $since): array;
}
