<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Csrf;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AccountService;
use Fbp\Service\AuthService;

final class AuthController
{
    public function __construct(private AuthService $auth, private Csrf $csrf)
    {
    }

    public function register(Request $request): Response
    {
        $b = $request->json();
        $user = $this->auth->register((string)($b['email'] ?? ''), (string)($b['password'] ?? ''), (string)($b['display_name'] ?? ''));
        return Response::data(['user' => self::present($user), 'csrf_token' => $this->csrf->token()], 201);
    }

    public function login(Request $request): Response
    {
        $b = $request->json();
        $user = $this->auth->login((string)($b['email'] ?? ''), (string)($b['password'] ?? ''));
        return Response::data(['user' => self::present($user), 'csrf_token' => $this->csrf->token()]);
    }

    public function logout(Request $request): Response
    {
        $this->auth->logout();
        return Response::noContent();
    }

    public function me(Request $request): Response
    {
        $user = $this->auth->currentUser();
        return Response::data(['user' => $user === null ? null : self::present($user), 'csrf_token' => $this->csrf->token()]);
    }

    /** 画面に返してよい項目だけ（password_hashなどは返さない） @param array<string, mixed> $u @return array<string, mixed> */
    public static function present(array $u): array
    {
        return [
            'id' => (string)$u['id'],
            'email' => $u['email'],
            'display_name' => $u['display_name'],
            'role' => $u['role'],
            'affiliation' => $u['affiliation'],
            'grade' => $u['grade'] === null ? null : (int)$u['grade'],
            'email_verified' => $u['email_verified_at'] !== null,
            'bio' => $u['bio'],
            'notify_email' => (int)$u['notify_email'] === 1,
            'password_set' => (int)($u['password_set'] ?? 1) === 1,
            'avatar_url' => AccountService::avatarUrl($u),
        ];
    }
}
