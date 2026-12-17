<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\RepoSyncService;

final class RepoController
{
    public function __construct(private RepoSyncService $sync, private AuthService $auth)
    {
    }

    public function sync(Request $request): Response
    {
        return Response::data($this->sync->syncBySlug($request->param('slug'), $this->auth->requireCurrentUser()));
    }
}
