<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ProjectService;

final class ProjectController
{
    public function __construct(private ProjectService $projects, private AuthService $auth)
    {
    }

    public function tags(Request $request): Response
    {
        return Response::data($this->projects->tags());
    }

    public function index(Request $request): Response
    {
        $page = $this->projects->page($request->query);
        return Response::data($page['items'], 200, ['next_cursor' => $page['next_cursor']]);
    }

    public function accounts(Request $request): Response
    {
        return Response::data($this->projects->searchAccounts((string)($request->query['q'] ?? '')));
    }

    public function supported(Request $request): Response
    {
        return Response::data($this->projects->supported($this->auth->requireCurrentUser()));
    }

    public function create(Request $request): Response
    {
        return Response::data($this->projects->create($this->auth->requireCurrentUser(), $request->json()), 201);
    }

    public function show(Request $request): Response
    {
        return Response::data($this->projects->detail($request->param('slug'), $this->auth->currentUser()));
    }

    public function update(Request $request): Response
    {
        return Response::data($this->projects->update($request->param('slug'), $this->auth->requireCurrentUser(), $request->json()));
    }
}
