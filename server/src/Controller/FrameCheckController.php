<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\FrameCheckService;

final class FrameCheckController
{
    public function __construct(private FrameCheckService $frames, private AuthService $auth)
    {
    }

    public function show(Request $request): Response
    {
        return Response::data($this->frames->check($request->param('slug'), $this->auth->requireCurrentUser()));
    }
}
