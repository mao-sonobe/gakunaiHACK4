<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\WidgetSettingsService;

final class WidgetSettingsController
{
    public function __construct(private WidgetSettingsService $settings, private AuthService $auth)
    {
    }

    public function show(Request $request): Response
    {
        return Response::data($this->settings->show($request->param('slug'), $this->auth->requireCurrentUser()));
    }

    public function update(Request $request): Response
    {
        return Response::data($this->settings->update($request->param('slug'), $this->auth->requireCurrentUser(), $request->json()));
    }

    public function origins(Request $request): Response
    {
        return Response::data($this->settings->setOrigins($request->param('slug'), $this->auth->requireCurrentUser(), $request->json()));
    }

    public function regenerateKey(Request $request): Response
    {
        return Response::data($this->settings->regenerateKey($request->param('slug'), $this->auth->requireCurrentUser()));
    }
}
