<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Csrf;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Repository\SystemRepository;

/** 動作確認と、ログイン前でも使う /auth/me。ログインは次の段階でAuthControllerに移す */
final class SystemController
{
    public function __construct(private SystemRepository $system, private Csrf $csrf)
    {
    }

    public function health(Request $request): Response
    {
        $db = $this->system->ping();
        $version = $this->system->schemaVersion();
        // マイグレーションがまだなら、使える状態ではないのでokはfalse
        return Response::data(['ok' => $db && $version !== null, 'db' => $db, 'schema_version' => $version]);
    }

    public function me(Request $request): Response
    {
        return Response::data(['user' => null, 'csrf_token' => $this->csrf->token()]);
    }
}
