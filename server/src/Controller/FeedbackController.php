<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\FeedbackService;

final class FeedbackController
{
    public function __construct(private FeedbackService $feedback, private AuthService $auth)
    {
    }

    public function postUpdateLog(Request $request): Response
    {
        return Response::data($this->feedback->postUpdateLog($request->param('slug'), $this->auth->requireCurrentUser(), $request->json()), 201);
    }

    public function drafts(Request $request): Response
    {
        return Response::data($this->feedback->drafts($request->param('slug'), $this->auth->requireCurrentUser()));
    }

    public function deleteDraft(Request $request): Response
    {
        $this->feedback->deleteDraft($request->param('slug'), $this->auth->requireCurrentUser(), (int)$request->param('id'));
        return Response::noContent();
    }

    public function updateLogs(Request $request): Response
    {
        return Response::data($this->feedback->updateLogs($request->param('slug'), $this->auth->currentUser()));
    }

    public function addHelpful(Request $request): Response
    {
        return Response::data($this->feedback->setHelpful((int)$request->param('id'), $this->auth->requireCurrentUser(), true));
    }

    public function removeHelpful(Request $request): Response
    {
        return Response::data($this->feedback->setHelpful((int)$request->param('id'), $this->auth->requireCurrentUser(), false));
    }

    public function authorStatus(Request $request): Response
    {
        return Response::data($this->feedback->setAuthorStatus((int)$request->param('id'), $this->auth->requireCurrentUser(), $request->json()));
    }

    public function addPinFixed(Request $request): Response
    {
        return Response::data($this->feedback->setPinFixed((int)$request->param('id'), $this->auth->requireCurrentUser(), true));
    }

    public function removePinFixed(Request $request): Response
    {
        return Response::data($this->feedback->setPinFixed((int)$request->param('id'), $this->auth->requireCurrentUser(), false));
    }

    public function myReviews(Request $request): Response
    {
        $out = $this->feedback->myReviews($this->auth->requireCurrentUser());
        return Response::data($out['data'], 200, $out['meta']);
    }
}
