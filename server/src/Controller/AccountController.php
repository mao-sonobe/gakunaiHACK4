<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AccountService;
use Fbp\Service\AuthService;

/** S-22 アカウント情報（docs/04_api.mdのアカウント情報） */
final class AccountController
{
    public function __construct(private AccountService $account, private AuthService $auth)
    {
    }

    public function requestEmailChange(Request $request): Response
    {
        $b = $request->json();
        $sent = $this->account->requestEmailChange(
            $this->auth->requireCurrentUser(),
            is_string($b['email'] ?? null) ? $b['email'] : '',
            is_string($b['current_password'] ?? null) ? $b['current_password'] : null,
        );
        return Response::data($sent, 202);
    }

    public function confirmEmailChange(Request $request): Response
    {
        $b = $request->json();
        $user = $this->account->confirmEmailChange($this->auth->requireCurrentUser(), is_string($b['token'] ?? null) ? $b['token'] : '');
        return Response::data(AuthController::present($user));
    }

    public function changePassword(Request $request): Response
    {
        $b = $request->json();
        $user = $this->account->changePassword(
            $this->auth->requireCurrentUser(),
            is_string($b['current_password'] ?? null) ? $b['current_password'] : null,
            is_string($b['password'] ?? null) ? $b['password'] : '',
        );
        return Response::data(AuthController::present($user));
    }

    public function uploadAvatar(Request $request): Response
    {
        return Response::data($this->account->uploadAvatar($this->auth->requireCurrentUser(), $request->files['image'] ?? null));
    }

    public function removeAvatar(Request $request): Response
    {
        $this->account->removeAvatar($this->auth->requireCurrentUser());
        return Response::noContent();
    }

    /** GET /files/avatars/{userId}.jpg。だれでも開ける（レビューを書いた人の丸として出すため） */
    public function avatarFile(Request $request): Response
    {
        if (!preg_match('/^(\d+)\.jpg$/', $request->param('name'), $m)) {
            throw HttpException::notFound();
        }
        $file = $this->account->avatarFile((int)$m[1]);
        return new Response(200, (string)file_get_contents($file), [
            'Content-Type' => 'image/jpeg',
            // URLに?v=を付けて、変えたら別のURLにしているので、長く持たせてよい
            'Cache-Control' => 'public, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
