<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Csrf;
use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ExternalLoginService;
use Fbp\Support\Config;
use Fbp\Support\Logger;

final class ExternalLoginController
{
    public function __construct(
        private ExternalLoginService $login,
        private AuthService $auth,
        private Csrf $csrf,
        private Config $config,
        private Logger $logger,
    ) {
    }

    public function providers(Request $request): Response
    {
        return Response::data($this->login->available());
    }

    /** GET /auth/{provider}/start。ブラウザで開くと、GoogleやGitHubの画面へ移る */
    public function start(Request $request): Response
    {
        return self::redirect($this->login->start($request->param('provider'), $request->query['return_to'] ?? '/'));
    }

    /** GET /auth/{provider}/callback。失敗しても、JSONではなく画面に戻す */
    public function callback(Request $request): Response
    {
        try {
            $path = $this->login->finish($request->param('provider'), $request->query);
        } catch (HttpException $e) {
            throw $e;
        } catch (\RuntimeException $e) {
            $this->logger->error('external_login_failed', ['provider' => $request->param('provider'), 'message' => $e->getMessage()]);
            $path = '/login?error=failed';
        }
        return self::redirect(rtrim((string)$this->config->require('app.url'), '/') . $path);
    }

    public function pending(Request $request): Response
    {
        return Response::data($this->login->pendingSignup());
    }

    public function complete(Request $request): Response
    {
        $out = $this->login->completeSignup((string)($request->json()['display_name'] ?? ''));
        return Response::data(['user' => AuthController::present($out['user']), 'csrf_token' => $this->csrf->token(), 'return_to' => $out['return_to']], 201);
    }

    public function linked(Request $request): Response
    {
        return Response::data($this->login->linked($this->auth->requireCurrentUser()));
    }

    private static function redirect(string $url): Response
    {
        return new Response(302, '', ['Location' => $url, 'Cache-Control' => 'no-store']);
    }
}
