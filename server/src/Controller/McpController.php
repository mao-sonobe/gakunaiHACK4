<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\AuthService;
use Fbp\Service\McpServer;
use Fbp\Service\McpTokenService;
use Fbp\Service\RateLimiter;
use Fbp\Support\Config;

final class McpController
{
    public function __construct(
        private McpServer $server,
        private McpTokenService $tokens,
        private AuthService $auth,
        private RateLimiter $limiter,
        private SettingsRepository $settings,
        private Config $config,
    ) {
    }

    /** POST /mcp。Cookie は使わず Authorization: Bearer で確かめる */
    public function handle(Request $request): Response
    {
        // ブラウザから別のサイトに呼ばれないよう、Origin が付いていたら自分のサイトだけ許す（MCPの仕様の勧め）
        $origin = $request->header('Origin');
        $own = (string)parse_url((string)$this->config->get('app.url', ''), PHP_URL_SCHEME) . '://' . (string)parse_url((string)$this->config->get('app.url', ''), PHP_URL_HOST)
            . (parse_url((string)$this->config->get('app.url', ''), PHP_URL_PORT) ? ':' . parse_url((string)$this->config->get('app.url', ''), PHP_URL_PORT) : '');
        if ($origin !== null && $origin !== '' && $origin !== $own) {
            return Response::json(McpServer::error(null, -32600, 'Origin not allowed'), 403);
        }
        $auth = (string)($request->header('Authorization') ?? '');
        $user = preg_match('/^Bearer\s+(\S+)$/', $auth, $m) ? $this->tokens->userFor($m[1]) : null;
        if ($user === null) {
            return Response::json(McpServer::error(null, -32001, 'マイページで発行したトークンを Authorization: Bearer で送ってください'), 401)
                ->withHeaders(['WWW-Authenticate' => 'Bearer realm="gakunai-feedback"']);
        }
        try {
            $bucket = 'mcp:' . $user['id'];
            $this->limiter->check($bucket, (int)$this->settings->get('mcp.per_minute', 30), 60);
            $this->limiter->hit($bucket);
        } catch (HttpException $e) {
            return Response::json(McpServer::error(null, -32000, $e->getMessage()), 429)->withHeaders(['Retry-After' => '60']);
        }
        $msg = json_decode($request->body, true);
        if (!is_array($msg) || array_is_list($msg)) {
            return Response::json(McpServer::error(null, -32700, 'Parse error（1回に1つのメッセージを送ってください）'), 400);
        }
        $out = $this->server->handle($msg, $user);
        return $out === null ? new Response(202) : Response::json($out);
    }

    /** GET /mcp：サーバーからの通知の流れ（SSE）は使わない */
    public function noStream(Request $request): Response
    {
        return (new Response(405))->withHeaders(['Allow' => 'POST']);
    }

    public function issueToken(Request $request): Response
    {
        return Response::data($this->tokens->issue($this->auth->requireCurrentUser(), $request->json()), 201);
    }

    public function tokens(Request $request): Response
    {
        return Response::data($this->tokens->list($this->auth->requireCurrentUser()));
    }

    public function revokeToken(Request $request): Response
    {
        $this->tokens->revoke((int)$request->param('id'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }
}
