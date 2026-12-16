<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ReportService;

final class ReportController
{
    public function __construct(private ReportService $reports, private AuthService $auth)
    {
    }

    public function create(Request $request): Response
    {
        return Response::data($this->reports->report((int)$request->param('id'), $this->auth->requireCurrentUser(), $request->json()), 201);
    }
}
