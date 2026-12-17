<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ReviewService;

final class ReviewController
{
    public function __construct(private ReviewService $reviews, private AuthService $auth)
    {
    }

    public function start(Request $request): Response
    {
        return Response::data($this->reviews->startDraft($request->param('slug'), $this->auth->requireCurrentUser()), 201);
    }

    public function index(Request $request): Response
    {
        $out = $this->reviews->listForProject($request->param('slug'), $this->auth->currentUser());
        return Response::data($out['data'], 200, $out['meta']);
    }

    public function show(Request $request): Response
    {
        return Response::data($this->reviews->show((int)$request->param('id'), $this->auth->requireCurrentUser()));
    }

    public function update(Request $request): Response
    {
        return Response::data($this->reviews->update((int)$request->param('id'), $this->auth->requireCurrentUser(), $request->json()));
    }

    public function submit(Request $request): Response
    {
        return Response::data($this->reviews->submit((int)$request->param('id'), $this->auth->requireCurrentUser()));
    }

    public function delete(Request $request): Response
    {
        $this->reviews->deleteDraft((int)$request->param('id'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }

    public function unlockStatus(Request $request): Response
    {
        return Response::data($this->reviews->unlockStatus($this->auth->requireCurrentUser()));
    }
}
