<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\Analytics\ExportService;
use Fbp\Service\AuthService;

final class ExportController
{
    public function __construct(private ExportService $export, private AuthService $auth)
    {
    }

    public function show(Request $request): Response
    {
        $out = $this->export->export($this->auth->requireCurrentUser(), $request->param('table'));
        return new Response(200, $out['csv'], [
            'Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="' . $out['filename'] . '"',
            'Cache-Control' => 'no-store',
        ]);
    }
}
