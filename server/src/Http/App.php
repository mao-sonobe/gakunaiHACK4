<?php

declare(strict_types=1);

namespace Fbp\Http;

use Fbp\Support\Logger;

/** 入口の処理：CSRF の確認、ルーティング、例外を JSON にする */
final class App
{
    public function __construct(private Router $router, private Csrf $csrf, private ?Logger $logger = null)
    {
    }

    public function handle(Request $request): Response
    {
        try {
            $this->csrf->verify($request);
            return $this->router->dispatch($request);
        } catch (HttpException $e) {
            return Response::fromException($e);
        } catch (\Throwable $e) {
            // 詳細はログにだけ出す（docs/04_api.md の server_error）
            $this->logger?->error('unhandled', ['type' => $e::class, 'message' => $e->getMessage(), 'at' => $e->getFile() . ':' . $e->getLine()]);
            return Response::fromException(new HttpException(500, 'server_error', 'サーバーでエラーが起きました。時間をおいてお試しください'));
        }
    }
}
