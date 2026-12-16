<?php

declare(strict_types=1);

namespace Fbp\GitHub;

/** GitHub REST API の読み取り（公開リポジトリだけ。docs/02_architecture.md の外部サービス） */
interface GitHubClient
{
    /**
     * リポジトリの情報。見つからないか非公開なら null。通信に失敗したら RuntimeException
     * @return array{private: bool, default_branch: string, pushed_at: ?string}|null
     */
    public function repo(string $owner, string $name): ?array;

    /**
     * $since（ISO 8601）以降のコミットの日時。新しい順、最大100件
     * @return list<string>
     */
    public function commitDatesSince(string $owner, string $name, string $since): array;
}
