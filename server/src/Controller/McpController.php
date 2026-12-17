<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Repository\SettingsRepository;
use Fbp\Service\AuthService;
use Fbp\Service\McpOAuthService;
use Fbp\Service\McpServer;
use Fbp\Service\McpTokenService;
use Fbp\Service\RateLimiter;
use Fbp\Support\Config;

final class McpController
{
    public function __construct(
        private McpServer $server,
        private McpTokenService $tokens,
        private McpOAuthService $oauth,
        private AuthService $auth,
        private RateLimiter $limiter,
        private SettingsRepository $settings,
        private Config $config,
    ) {
    }

    /** POST /mcp。Cookieは使わずAuthorization: Bearerで確かめる */
    public function handle(Request $request): Response
    {
        // ブラウザから別のサイトに呼ばれないよう、Originが付いていたら自分のサイトだけ許す（MCPの仕様の勧め）
        $origin = $request->header('Origin');
        $own = (string)parse_url((string)$this->config->get('app.url', ''), PHP_URL_SCHEME) . '://' . (string)parse_url((string)$this->config->get('app.url', ''), PHP_URL_HOST)
            . (parse_url((string)$this->config->get('app.url', ''), PHP_URL_PORT) ? ':' . parse_url((string)$this->config->get('app.url', ''), PHP_URL_PORT) : '');
        if ($origin !== null && $origin !== '' && $origin !== $own) {
            return Response::json(McpServer::error(null, -32600, 'Origin not allowed'), 403);
        }
        $auth = (string)($request->header('Authorization') ?? '');
        $user = preg_match('/^Bearer\s+(\S+)$/', $auth, $m) ? ($this->tokens->userFor($m[1]) ?? $this->oauth->userFor($m[1])) : null;
        if ($user === null) {
            // resource_metadataを見たアプリは、ブラウザを開いてログインと許可に進む（docs/07_ai.mdの9.6）
            return Response::json(McpServer::error(null, -32001, 'ブラウザでログインしてつなぐか、マイページで発行したトークンをAuthorization: Bearerで送ってください'), 401)
                ->withHeaders(['WWW-Authenticate' => 'Bearer realm="gakunai-feedback"' . ($auth === '' ? '' : ', error="invalid_token"')
                    . ', resource_metadata="' . $this->oauth->resourceMetadataUrl() . '"']);
        }
        try {
            $this->limiter->consume('mcp:' . $user['id'], (int)$this->settings->get('mcp.per_minute', 30), 60);
        } catch (HttpException $e) {
            return Response::json(McpServer::error(null, -32000, $e->getMessage()), 429)->withHeaders(['Retry-After' => (string)($e->retryAfter ?? 60)]);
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
