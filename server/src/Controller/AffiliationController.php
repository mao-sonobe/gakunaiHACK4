<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AffiliationService;
use Fbp\Service\AuthService;

/** 学内の確認とOB・OGの申請（S-12、S-12c）と、運営の審査（S-18）。docs/04_api.md */
final class AffiliationController
{
    public function __construct(private AffiliationService $affiliation, private AuthService $auth)
    {
    }

    public function sendCampus(Request $request): Response
    {
        $user = $this->auth->requireCurrentUser();
        $b = $request->json();
        return Response::data($this->affiliation->sendCampusVerification($user, is_string($b['email'] ?? null) ? $b['email'] : ''), 202);
    }

    public function confirmCampus(Request $request): Response
    {
        // メールを開いたブラウザでログインしていなくても、トークンだけで確かめられる
        $user = $this->auth->currentUser();
        $b = $request->json();
        $updated = $this->affiliation->confirmCampus($user, is_string($b['token'] ?? null) ? $b['token'] : '');
        // ログインしていなければ、メールアドレスなどは返さず、名前と学内になったことだけを返す
        return Response::data(['user' => $user === null
            ? ['display_name' => $updated['display_name'], 'affiliation' => $updated['affiliation']]
            : AuthController::present($updated)]);
    }

    public function myApplication(Request $request): Response
    {
        return Response::data($this->affiliation->myApplication($this->auth->requireCurrentUser()));
    }

    public function apply(Request $request): Response
    {
        $user = $this->auth->requireCurrentUser();
        [$alumni, $errors] = $this->affiliation->checkAlumni($request->json());
        if ($alumni === null) {
            throw HttpException::validation($errors);
        }
        return Response::data($this->affiliation->applyAlumni($user, $alumni), 201);
    }

    public function applications(Request $request): Response
    {
        $this->auth->requireAdmin();
        $out = $this->affiliation->applications($request->query);
        return Response::data($out['data'], 200, $out['meta']);
    }

    public function approve(Request $request): Response
    {
        return Response::data($this->affiliation->approve((int)$request->param('id'), $this->auth->requireAdmin()));
    }

    public function reject(Request $request): Response
    {
        $admin = $this->auth->requireAdmin();
        return Response::data($this->affiliation->reject((int)$request->param('id'), $admin, $request->json()['reason'] ?? null));
    }
}
