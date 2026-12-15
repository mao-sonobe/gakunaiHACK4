<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Csrf;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Repository\SystemRepository;

/** 動作確認と、ログイン前でも使う /auth/me。ログインは次の段階で AuthController に移す */
final class SystemController
{
    public function __construct(private SystemRepository $system, private Csrf $csrf)
    {
    }

    public function health(Request $request): Response
    {
        return Response::data(['ok' => true, 'db' => $this->system->ping(), 'schema_version' => $this->system->schemaVersion()]);
    }

    public function me(Request $request): Response
    {
        return Response::data(['user' => null, 'csrf_token' => $this->csrf->token()]);
    }
}
