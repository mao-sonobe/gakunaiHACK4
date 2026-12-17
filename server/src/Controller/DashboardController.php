<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\Analytics\DashboardService;
use Fbp\Service\AuthService;

final class DashboardController
{
    public function __construct(private DashboardService $dashboard, private AuthService $auth)
    {
    }

    public function show(Request $request): Response
    {
        return Response::data($this->dashboard->get($this->auth->requireCurrentUser(), $request->query));
    }
}
