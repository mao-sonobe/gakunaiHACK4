<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\PasswordResetService;

/** S-05 パスワードの再設定（docs/04_api.md の POST /auth/password/forgot、POST /auth/password/reset） */
final class PasswordResetController
{
    public function __construct(private PasswordResetService $resets)
    {
    }

    public function forgot(Request $request): Response
    {
        $b = $request->json();
        $this->resets->forgot(is_string($b['email'] ?? null) ? $b['email'] : '');
        return Response::data(['sent' => true]);
    }

    public function reset(Request $request): Response
    {
        $b = $request->json();
        $this->resets->reset(
            is_string($b['token'] ?? null) ? $b['token'] : '',
            is_string($b['password'] ?? null) ? $b['password'] : '',
        );
        return Response::data(['reset' => true]);
    }
}
