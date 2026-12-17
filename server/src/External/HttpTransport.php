<?php

declare(strict_types=1);

namespace Fbp\External;

/** 外部のAPIにPOSTする部分。テストでは偽物に差し替えて、実際には通信しない */
interface HttpTransport
{
    /**
     * @param array<string, string> $headers
     * @return array{status: int, body: string}
     * @throws TransportException 相手に届かなかったとき（接続できない、時間切れなど）
     */
    public function post(string $url, array $headers, string $body, int $timeoutSeconds): array;
}
