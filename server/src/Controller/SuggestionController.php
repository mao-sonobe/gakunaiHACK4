<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\Suggestion\SuggestionService;

/** AI改善提案（S-08の改善タブ、S-11） */
final class SuggestionController
{
    public function __construct(private SuggestionService $suggestions, private AuthService $auth)
    {
    }

    public function create(Request $request): Response
    {
        return Response::data($this->suggestions->request($request->param('slug'), $this->auth->requireCurrentUser()), 202);
    }

    public function index(Request $request): Response
    {
        $r = $this->suggestions->list($request->param('slug'), $this->auth->requireCurrentUser());
        return Response::data($r['data'], 200, $r['meta']);
    }

    public function show(Request $request): Response
    {
        return Response::data($this->suggestions->show((int)$request->param('id'), $this->auth->requireCurrentUser()));
    }

    public function decide(Request $request): Response
    {
        $body = $request->json();
        return Response::data($this->suggestions->decide((int)$request->param('id'), $body['decision'] ?? null, $this->auth->requireCurrentUser()));
    }
}
