<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\McpOAuthException;
use Fbp\Service\McpOAuthService;

final class McpOAuthController
{
    public function __construct(private McpOAuthService $oauth, private AuthService $auth)
    {
    }

    public function resourceMetadata(Request $request): Response
    {
        return Response::json($this->oauth->resourceMetadata());
    }

    public function serverMetadata(Request $request): Response
    {
        return Response::json($this->oauth->serverMetadata());
    }

    public function register(Request $request): Response
    {
        return $this->oauthResponse(fn () => Response::json($this->oauth->register($request->json()), 201));
    }

    public function token(Request $request): Response
    {
        return $this->oauthResponse(fn () => Response::json($this->oauth->token($request->form)));
    }

    /** 許可の画面（/connect）が、つなぐアプリの名前などを読む */
    public function describe(Request $request): Response
    {
        $this->auth->requireCurrentUser();
        return Response::data($this->oauth->describe($request->query));
    }

    /** 許可の画面のボタン。CSRFトークンが要る */
    public function decide(Request $request): Response
    {
        $user = $this->auth->requireCurrentUser();
        $b = $request->json();
        return Response::data(['redirect_to' => $this->oauth->decide($user, is_array($b['request'] ?? null) ? $b['request'] : [], ($b['allow'] ?? false) === true)]);
    }

    public function connections(Request $request): Response
    {
        return Response::data($this->oauth->connections($this->auth->requireCurrentUser()));
    }

    public function disconnect(Request $request): Response
    {
        $this->oauth->disconnect((int)$request->param('id'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }

    /** @param callable(): Response $fn */
    private function oauthResponse(callable $fn): Response
    {
        try {
            $res = $fn();
        } catch (McpOAuthException $e) {
            $res = Response::json(['error' => $e->error, 'error_description' => $e->getMessage()], $e->status);
        } catch (HttpException $e) {
            $res = Response::json(['error' => $e->status === 429 ? 'temporarily_unavailable' : 'invalid_request', 'error_description' => $e->getMessage()], $e->status);
        }
        return $res->withHeaders(['Cache-Control' => 'no-store']);
    }
}
