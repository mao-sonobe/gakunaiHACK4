<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ReportService;

/** 運営だけの操作（/admin/*）。入口で role=admin を確かめる（docs/09_security_privacy.md の4章） */
final class AdminController
{
    public function __construct(private ReportService $reports, private AuthService $auth)
    {
    }

    public function reports(Request $request): Response
    {
        return Response::data($this->reports->listForAdmin($this->auth->requireAdmin(), $request->query));
    }

    public function resolveReport(Request $request): Response
    {
        return Response::data($this->reports->resolve((int)$request->param('id'), $this->auth->requireAdmin(), $request->json()));
    }

    public function reviewStatus(Request $request): Response
    {
        return Response::data($this->reports->setReviewStatus((int)$request->param('id'), $this->auth->requireAdmin(), $request->json()));
    }
}
