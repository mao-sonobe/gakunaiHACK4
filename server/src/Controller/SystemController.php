<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Repository\SystemRepository;

/** 動作確認 */
final class SystemController
{
    public function __construct(private SystemRepository $system)
    {
    }

    public function health(Request $request): Response
    {
        $db = $this->system->ping();
        $version = $this->system->schemaVersion();
        // マイグレーションがまだなら、使える状態ではないのでokはfalse
        return Response::data(['ok' => $db && $version !== null, 'db' => $db, 'schema_version' => $version]);
    }

}
