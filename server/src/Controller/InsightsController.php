<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\InsightsService;

/** 作者が見る行動ログの集計（S-08のデータタブ） */
final class InsightsController
{
    public function __construct(private InsightsService $insights, private AuthService $auth)
    {
    }

    public function show(Request $request): Response
    {
        // ?days[]=… のような配列は使わない
        $q = array_filter($request->query, 'is_string');
        return Response::data($this->insights->show($request->param('slug'), $this->auth->requireCurrentUser(), $q));
    }
}
