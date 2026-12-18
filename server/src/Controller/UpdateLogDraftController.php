<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\UpdateLogDraftService;

/** AIが書いた改善の記録の下書き（S-08の付箋の中に出す） */
final class UpdateLogDraftController
{
    public function __construct(private UpdateLogDraftService $drafts, private AuthService $auth)
    {
    }

    public function index(Request $request): Response
    {
        return Response::data($this->drafts->list($request->param('slug'), $this->auth->requireCurrentUser()));
    }

    public function delete(Request $request): Response
    {
        $this->drafts->delete((int)$request->param('id'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }
}
