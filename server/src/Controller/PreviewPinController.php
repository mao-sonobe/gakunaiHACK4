<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\PreviewPinService;

/** プレビューの上に貼る付箋（docs/04_api.md） */
final class PreviewPinController
{
    public function __construct(private PreviewPinService $pins, private AuthService $auth)
    {
    }

    public function create(Request $request): Response
    {
        return Response::data($this->pins->add((int)$request->param('id'), $this->auth->requireCurrentUser(), $request->json()), 201);
    }

    public function delete(Request $request): Response
    {
        $this->pins->delete((int)$request->param('id'), (int)$request->param('pinId'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }
}
