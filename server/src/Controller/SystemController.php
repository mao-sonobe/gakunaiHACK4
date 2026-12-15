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
        return Response::data(['ok' => true, 'db' => $this->system->ping(), 'schema_version' => $this->system->schemaVersion()]);
    }

}
