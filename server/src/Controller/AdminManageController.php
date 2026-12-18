<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AdminManageService;
use Fbp\Service\AuthService;

/** 運営の管理（S-18）。入口でrole=adminを確かめる（docs/09_security_privacy.mdの4章） */
final class AdminManageController
{
    public function __construct(private AdminManageService $manage, private AuthService $auth)
    {
    }

    public function users(Request $request): Response
    {
        $this->auth->requireAdmin();
        $out = $this->manage->users($request->query);
        return Response::data($out['data'], 200, $out['meta']);
    }

    public function updateUser(Request $request): Response
    {
        return Response::data($this->manage->updateUser((int)$request->param('id'), $this->auth->requireAdmin(), $request->json()));
    }

    public function deleteUser(Request $request): Response
    {
        return Response::data($this->manage->deleteUser((int)$request->param('id'), $this->auth->requireAdmin()));
    }

    public function projects(Request $request): Response
    {
        $this->auth->requireAdmin();
        $out = $this->manage->projects($request->query);
        return Response::data($out['data'], 200, $out['meta']);
    }

    public function updateProject(Request $request): Response
    {
        return Response::data($this->manage->updateProject((int)$request->param('id'), $this->auth->requireAdmin(), $request->json()));
    }

    public function deleteProject(Request $request): Response
    {
        $this->manage->deleteProject((int)$request->param('id'), $this->auth->requireAdmin());
        return Response::noContent();
    }

    public function settings(Request $request): Response
    {
        $this->auth->requireAdmin();
        return Response::data($this->manage->settings());
    }

    public function updateSettings(Request $request): Response
    {
        return Response::data($this->manage->updateSettings($this->auth->requireAdmin(), $request->json()));
    }
}
