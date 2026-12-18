<?php

declare(strict_types=1);

namespace Fbp\Tests\Db;

use DateTimeImmutable;
use DateTimeZone;
use Fbp\External\ImageFetcher;
use Fbp\Http\HttpException;
use Fbp\Repository\ProjectRepository;
use Fbp\Repository\RateLimitRepository;
use Fbp\Repository\UserRepository;
use Fbp\Service\ProjectService;
use Fbp\Service\RateLimiter;
use Fbp\Service\ThumbnailService;
use Fbp\Support\Clock;
use Fbp\Support\Config;

final class ThumbnailServiceTest extends DbTestCase
{
    /** @var array<string, array{status: int, type: string, body: string, url: string}> */
    public array $pages = [];
    /** @var list<string> */
    public array $asked = [];
    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dir = sys_get_temp_dir() . '/fbp-thumb-' . bin2hex(random_bytes(4));
        mkdir($this->dir);
    }

    protected function tearDown(): void
    {
        if (isset($this->dir)) {
            exec('rm -rf ' . escapeshellarg($this->dir));
        }
    }

    private function service(): ThumbnailService
    {
        $clock = new Clock(new DateTimeImmutable('2026-12-18 00:00:00', new DateTimeZone('UTC')));
        $fetcher = new class ($this) implements ImageFetcher {
            public function __construct(private ThumbnailServiceTest $t)
            {
            }

            public function get(string $url, int $maxBytes, array $headers = []): ?array
            {
                $this->t->asked[] = $url;
                return $this->t->pages[$url] ?? null;
            }
        };
        return new ThumbnailService(new ProjectRepository($this->pdo), $fetcher, new RateLimiter(new RateLimitRepository($this->pdo), $clock), new Config([]), $clock, $this->dir);
    }

    private function page(string $url, string $body, string $type = 'text/html'): void
    {
        $this->pages[$url] = ['status' => 200, 'type' => $type, 'body' => $body, 'url' => $url];
    }

    private function image(string $url, int $w = 640, int $h = 360): void
    {
        $img = imagecreatetruecolor($w, $h);
        ob_start();
        imagepng($img);
        $this->page($url, (string)ob_get_clean(), 'image/png');
    }

    /** @return array<string, mixed> */
    private function user(string $email = 'a@stu.example.ac.jp'): array
    {
        $users = new UserRepository($this->pdo);
        return $users->findById($users->create($email, 'x', 'まお', 'campus'));
    }

    /** @param array<string, mixed> $owner @return array<string, mixed> */
    private function project(array $owner): array
    {
        $created = (new ProjectService(new ProjectRepository($this->pdo), new Config([])))->create($owner, [
            'title' => 'Ofukuro', 'summary' => '家庭の味', 'deploy_url' => 'https://ofukuro.example.app', 'repo_url' => 'https://github.com/mao/ofukuro',
        ]);
        return (new ProjectRepository($this->pdo))->findBySlug($created['slug']);
    }

    /** @param array<string, mixed> $p @return array<string, mixed> */
    private function row(array $p): array
    {
        return (new ProjectRepository($this->pdo))->findById((int)$p['id']);
    }

    public function test作品のページのogimageをいちばん先に使う(): void
    {
        $p = $this->project($this->user());
        $this->page('https://ofukuro.example.app', '<meta property="og:image" content="/og.png">');
        $this->image('https://ofukuro.example.app/og.png', 1280, 720);

        self::assertSame(1, $this->service()->runPending());
        $row = $this->row($p);
        self::assertSame('og', $row['thumbnail_source']);
        self::assertSame('/api/files/projects/' . $p['id'] . '.jpg?v=' . strtotime('2026-12-18 00:00:00 UTC'), ThumbnailService::urlFor($row));
        self::assertSame([736, 414], array_slice((array)getimagesize($this->dir . '/projects/' . $p['id'] . '.jpg'), 0, 2), '幅736pxに縮める（小さい画像は広げない）');
        self::assertNotContains('https://github.com/mao/ofukuro', $this->asked, '見つかったら、その先は読まない');
        self::assertSame(0, $this->service()->runPending(), '一度探した作品は、定期処理では探し直さない');
    }

    public function testGitHubの自動のカードは飛ばしてREADMEの画像を使う(): void
    {
        $p = $this->project($this->user());
        $this->page('https://github.com/mao/ofukuro', '<meta property="og:image" content="https://opengraph.githubassets.com/x/mao/ofukuro">');
        $this->page('https://api.github.com/repos/mao/ofukuro/readme', "![icon](icon.png)\n![画面](docs/screen.png)", 'text/plain');
        $this->image('https://raw.githubusercontent.com/mao/ofukuro/HEAD/icon.png', 64, 64);
        $this->image('https://raw.githubusercontent.com/mao/ofukuro/HEAD/docs/screen.png');

        $this->service()->runPending();
        self::assertSame('readme', $this->row($p)['thumbnail_source']);
        self::assertNotContains('https://opengraph.githubassets.com/x/mao/ofukuro', $this->asked);
    }

    public function testどこにも画像がなければサムネイルはなし(): void
    {
        $p = $this->project($this->user());
        $this->service()->runPending();
        $row = $this->row($p);
        self::assertNull($row['thumbnail_source']);
        self::assertNull(ThumbnailService::urlFor($row));
        self::assertNotNull($row['thumbnail_checked_at']);
    }

    public function test作者が選んだ画像は自動で上書きせず外すと取り直す(): void
    {
        $owner = $this->user();
        $p = $this->project($owner);
        $this->page('https://ofukuro.example.app', '<meta property="og:image" content="https://ofukuro.example.app/og.png">');
        $this->image('https://ofukuro.example.app/og.png');
        $tmp = $this->dir . '/upload.png';
        file_put_contents($tmp, $this->pages['https://ofukuro.example.app/og.png']['body']);

        $res = $this->service()->upload($p['slug'], $owner, ['error' => UPLOAD_ERR_OK, 'size' => filesize($tmp), 'tmp_name' => $tmp]);
        self::assertSame('upload', $res['source']);
        $this->asked = [];
        self::assertSame(['thumbnail_url' => $res['thumbnail_url'], 'source' => 'upload'], $this->service()->refreshBySlug($p['slug'], $owner));
        self::assertSame([], $this->asked, '選んだ画像があるときは、外へ読みに行かない');

        self::assertSame('og', $this->service()->removeUpload($p['slug'], $owner)['source']);
    }

    public function testURLを変えたら取り直しメンバーでなければ触れない(): void
    {
        $owner = $this->user();
        $p = $this->project($owner);
        $this->service()->runPending();
        (new ProjectService(new ProjectRepository($this->pdo), new Config([])))->update($p['slug'], $owner, ['title' => '変えた']);
        self::assertSame(0, $this->service()->runPending(), 'URLを変えていなければ、取り直さない');
        (new ProjectService(new ProjectRepository($this->pdo), new Config([])))->update($p['slug'], $owner, ['deploy_url' => 'https://new.example.app']);
        self::assertSame(1, $this->service()->runPending());

        $other = $this->user('b@stu.example.ac.jp');
        try {
            $this->service()->refreshBySlug($p['slug'], $other);
            self::fail('メンバー以外は404');
        } catch (HttpException $e) {
            self::assertSame(404, $e->status);
        }
    }
}
