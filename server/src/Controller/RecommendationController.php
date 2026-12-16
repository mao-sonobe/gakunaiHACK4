<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\Recommendation\RecommendationService;

final class RecommendationController
{
    public function __construct(private RecommendationService $recommendations, private AuthService $auth)
    {
    }

    public function reviewTargets(Request $request): Response
    {
        return Response::data($this->recommendations->reviewTargets($this->auth->requireCurrentUser(), $request->query));
    }

    public function click(Request $request): Response
    {
        $this->recommendations->click((int)$request->param('id'), $this->auth->requireCurrentUser());
        return Response::noContent();
    }
}
