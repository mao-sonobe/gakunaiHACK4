<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ImprovementChatService;

/** 付箋についてAIと話したやり取りの記録（S-08の開いた付箋の中に出す） */
final class ImprovementChatController
{
    public function __construct(private ImprovementChatService $chats, private AuthService $auth)
    {
    }

    public function index(Request $request): Response
    {
        return Response::data($this->chats->listForProject((string)$request->param('slug'), $this->auth->requireCurrentUser()));
    }

    public function delete(Request $request): Response
    {
        $this->chats->delete((int)$request->param('id'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }
}
