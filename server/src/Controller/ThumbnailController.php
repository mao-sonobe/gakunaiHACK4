<?php

declare(strict_types=1);

namespace Fbp\Controller;

use Fbp\Http\HttpException;
use Fbp\Http\Request;
use Fbp\Http\Response;
use Fbp\Service\AuthService;
use Fbp\Service\ThumbnailService;

/** 作品のサムネイル（docs/04_api.mdの「サムネイル」） */
final class ThumbnailController
{
    public function __construct(private ThumbnailService $thumbnails, private AuthService $auth)
    {
    }

    public function refresh(Request $request): Response
    {
        return Response::data($this->thumbnails->refreshBySlug($request->param('slug'), $this->auth->requireCurrentUser()));
    }

    public function upload(Request $request): Response
    {
        return Response::data($this->thumbnails->upload($request->param('slug'), $this->auth->requireCurrentUser(), $request->files['image'] ?? null));
    }

    public function remove(Request $request): Response
    {
        return Response::data($this->thumbnails->removeUpload($request->param('slug'), $this->auth->requireCurrentUser()));
    }

    /** GET /files/projects/{id}.jpg */
    public function file(Request $request): Response
    {
        if (!preg_match('/^(\d+)\.jpg$/', $request->param('name'), $m)) {
            throw HttpException::notFound();
        }
        $viewer = $this->auth->currentUser();
        $file = $this->thumbnails->file((int)$m[1], $viewer);
        return new Response(200, (string)file_get_contents($file), [
            'Content-Type' => 'image/jpeg',
            // URLに?v=を付けて、変わったら別のURLにしているので、長く持たせてよい
            'Cache-Control' => 'private, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
