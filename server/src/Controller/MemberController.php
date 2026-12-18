<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\MemberService;

final class MemberController
{
    public function __construct(private MemberService $members, private AuthService $auth)
    {
    }

    public function invite(Request $request): Response
    {
        return Response::data($this->members->invite($request->param('slug'), $this->auth->requireCurrentUser(), $request->json()), 201);
    }

    public function pending(Request $request): Response
    {
        $list = $this->members->pending($request->param('slug'), $this->auth->requireCurrentUser());
        // 画面が「あと何人招待できるか」を出せるように、上限も返す
        return Response::data($list, 200, ['max_members' => $this->members->maxMembers()]);
    }

    public function cancel(Request $request): Response
    {
        $this->members->cancel($request->param('slug'), $this->auth->requireCurrentUser(), (int)$request->param('id'));
        return Response::noContent();
    }

    public function preview(Request $request): Response
    {
        return Response::data($this->members->preview($request->param('token'), $this->auth->currentUser()));
    }

    public function leave(Request $request): Response
    {
        $this->members->leave($request->param('slug'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }

    public function accept(Request $request): Response
    {
        return Response::data($this->members->accept($request->param('token'), $this->auth->requireCurrentUser()));
    }

    public function remove(Request $request): Response
    {
        $this->members->remove($request->param('slug'), $this->auth->requireCurrentUser(), (int)$request->param('userId'));
        return Response::noContent();
    }
}
