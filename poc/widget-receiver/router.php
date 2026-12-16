<?php
// ウィジェット試作用の受け口（#2）。本体（server/）ができるまでの使い捨て。
// docs/04_api.md の /widget/* と同じ形で受け、SQLite に保存する。
// 起動：docker run --rm -p 8080:8080 -v <repo>:/app -w /app php:8.2-cli php -S 0.0.0.0:8080 poc/widget-receiver/router.php
declare(strict_types=1);

const TOKEN_TTL_SEC = 15 * 60;
const COMMENT_MAX = 500;
const SHOT_MAX_BYTES = 1024 * 1024;
const DEMO_WORK_URL = 'http://localhost:5174/';

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
$method = $_SERVER['REQUEST_METHOD'];

// ビルドしたウィジェットは server/public から配る
if ($method === 'GET' && preg_match('#^/(widget(-shot)?\.js)$#', $path, $m)) {
    $file = __DIR__ . '/../../server/public/' . $m[1];
    if (!is_file($file)) { http_response_code(404); exit('widget not built'); }
    header('Content-Type: application/javascript; charset=utf-8');
    header('Cache-Control: no-cache');
    readfile($file);
    return true;
}

$db = db();

if (str_starts_with($path, '/api/widget/')) {
    handleWidget($db, $method, substr($path, strlen('/api/widget')));
    return true;
}
if ($method === 'GET' && $path === '/poc/start') { startReview($db); return true; }
if ($method === 'GET' && preg_match('#^/poc/reviews/(\d+)$#', $path, $m)) { showReview($db, (int)$m[1]); return true; }
if ($method === 'GET' && preg_match('#^/poc/shots/(\d+)\.jpg$#', $path, $m)) { sendShot((int)$m[1]); return true; }
if ($method === 'GET' && $path === '/') { header('Location: /poc/start'); return true; }

http_response_code(404);
echo 'not found';
return true;

// ---------------------------------------------------------------------------

function db(): PDO
{
    $pdo = new PDO('sqlite:' . __DIR__ . '/data/poc.sqlite');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec(file_get_contents(__DIR__ . '/schema.sql'));
    return $pdo;
}

function json(int $status, ?array $body = null): void
{
    http_response_code($status);
    if ($body !== null) {
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($body, JSON_UNESCAPED_UNICODE);
    }
}

function fail(int $status, string $code, string $message): void
{
    json($status, ['error' => ['code' => $code, 'message' => $message]]);
}

/** widget_key と Origin の組み合わせが登録されていれば作品を返す（docs/09 の5章） */
function projectFor(PDO $db, string $key, string $origin): ?array
{
    $st = $db->prepare('SELECT p.* FROM projects p JOIN project_origins o ON o.project_id = p.id
                        WHERE p.widget_key = ? AND o.origin = ?');
    $st->execute([$key, $origin]);
    return $st->fetch() ?: null;
}

function handleWidget(PDO $db, string $method, string $sub): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = $origin !== '' && (bool)$db->query(
        'SELECT 1 FROM project_origins WHERE origin = ' . $db->quote($origin)
    )->fetchColumn();
    if ($allowed) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Methods: POST, DELETE, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type');
        header('Access-Control-Max-Age: 600');
    }
    if ($method === 'OPTIONS') { json($allowed ? 204 : 403); return; }
    if (!$allowed) { fail(403, 'forbidden', '登録されていないオリジンです'); return; }

    if ($method === 'POST' && $sub === '/session') { widgetSession($db, $origin); return; }
    if ($method === 'POST' && $sub === '/pins') { createPin($db, $origin); return; }
    if ($method === 'POST' && preg_match('#^/pins/(\d+)/screenshot$#', $sub, $m)) { saveShot($db, $origin, (int)$m[1]); return; }
    if ($method === 'DELETE' && preg_match('#^/pins/(\d+)$#', $sub, $m)) { deletePin($db, $origin, (int)$m[1]); return; }
    fail(404, 'not_found', '見つかりません');
}

function body(): array
{
    $b = json_decode(file_get_contents('php://input') ?: '', true);
    return is_array($b) ? $b : [];
}

/** トークンからレビューを探す。発行から15分以内（使い始めたら3時間）だけ有効 */
function reviewForToken(PDO $db, int $projectId, string $token): ?array
{
    if ($token === '') return null;
    $st = $db->prepare('SELECT s.*, r.project_id FROM review_sessions s JOIN reviews r ON r.id = s.review_id
                        WHERE s.token_hash = ? AND r.project_id = ?');
    $st->execute([hash('sha256', $token), $projectId]);
    $s = $st->fetch();
    if (!$s) return null;
    $now = time();
    $valid = $s['first_used_at'] ? $now < $s['first_used_at'] + 3 * 3600 : $now < $s['created_at'] + TOKEN_TTL_SEC;
    if (!$valid) return null;
    if (!$s['first_used_at']) {
        $db->prepare('UPDATE review_sessions SET first_used_at = ? WHERE id = ?')->execute([$now, $s['id']]);
    }
    return $s;
}

function widgetSession(PDO $db, string $origin): void
{
    $b = body();
    $p = projectFor($db, (string)($b['widget_key'] ?? ''), $origin);
    if (!$p) { fail(403, 'forbidden', 'ウィジェットのキーが合いません'); return; }
    $s = reviewForToken($db, (int)$p['id'], (string)($b['review_token'] ?? ''));
    $review = null;
    if ($s) {
        $n = $db->prepare('SELECT COUNT(*) FROM review_pins WHERE review_id = ?');
        $n->execute([$s['review_id']]);
        $review = [
            'id' => (string)$s['review_id'],
            'project_title' => $p['title'],
            'pin_count' => (int)$n->fetchColumn(),
            'return_url' => baseUrl() . '/poc/reviews/' . $s['review_id'],
        ];
    }
    json(200, ['data' => ['tracking' => false, 'review' => $review]]);
}

function createPin(PDO $db, string $origin): void
{
    $b = body();
    $p = projectFor($db, (string)($b['widget_key'] ?? ''), $origin);
    if (!$p) { fail(403, 'forbidden', 'ウィジェットのキーが合いません'); return; }
    // 保存先のレビューは本文のreview_idではなく、トークンから決める（ほかの人のレビューに足せないように）
    $s = reviewForToken($db, (int)$p['id'], (string)($b['review_token'] ?? ''));
    if (!$s) {
        fail(403, 'forbidden', 'レビューの期限が切れました。プラットフォームから開き直してください'); return;
    }
    $comment = trim((string)($b['comment'] ?? ''));
    if ($comment === '' || mb_strlen($comment) > COMMENT_MAX) {
        fail(422, 'validation_failed', 'コメントは1〜' . COMMENT_MAX . '字で書いてください'); return;
    }
    $pageUrl = stripQuery((string)($b['page_url'] ?? ''));
    $nums = fn($v, $n) => is_array($v) && count($v) === $n ? array_map('floatval', $v) : array_fill(0, $n, 0.0);
    [$rx, $ry] = $nums($b['el_ratio'] ?? null, 2);
    [$px, $py] = $nums($b['page_xy'] ?? null, 2);
    [$vw, $vh] = $nums($b['viewport'] ?? null, 2);
    [$sx, $sy] = $nums($b['scroll_xy'] ?? null, 2);
    $db->prepare('INSERT INTO review_pins (review_id, page_url, page_path, selector, el_x_ratio, el_y_ratio,
                  page_x, page_y, viewport_w, viewport_h, scroll_x, scroll_y, comment, created_at)
                  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        ->execute([(int)$s['review_id'], $pageUrl, parse_url($pageUrl, PHP_URL_PATH) ?: '/',
            mb_substr((string)($b['selector'] ?? ''), 0, 1000), clamp01($rx), clamp01($ry),
            (int)$px, (int)$py, (int)$vw, (int)$vh, (int)$sx, (int)$sy, $comment, time()]);
    json(201, ['id' => (string)$db->lastInsertId()]);
}

/** 付箋が、送られてきたウィジェットのキーとレビューのトークンのレビューのものか */
function pinOwnedBy(PDO $db, int $pinId, string $origin, array $b): bool
{
    $p = projectFor($db, (string)($b['widget_key'] ?? ''), $origin);
    if (!$p) return false;
    $s = reviewForToken($db, (int)$p['id'], (string)($b['review_token'] ?? ''));
    if (!$s) return false;
    $st = $db->prepare('SELECT 1 FROM review_pins WHERE id = ? AND review_id = ?');
    $st->execute([$pinId, $s['review_id']]);
    return (bool)$st->fetchColumn();
}

function saveShot(PDO $db, string $origin, int $pinId): void
{
    // multipartなので、キーとトークンはフォームの項目で受け取る
    if (!pinOwnedBy($db, $pinId, $origin, $_POST)) { fail(404, 'not_found', '付箋がありません'); return; }
    $f = $_FILES['image'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK || $f['size'] > SHOT_MAX_BYTES) {
        fail(422, 'validation_failed', '画像は1MB以下のJPEGで送ってください'); return;
    }
    $head = file_get_contents($f['tmp_name'], false, null, 0, 3);
    if ($head !== "\xFF\xD8\xFF") { fail(422, 'validation_failed', 'JPEGではありません'); return; }
    move_uploaded_file($f['tmp_name'], __DIR__ . "/data/shot-$pinId.jpg");
    $db->prepare('UPDATE review_pins SET has_shot = 1 WHERE id = ?')->execute([$pinId]);
    json(204);
}

function deletePin(PDO $db, string $origin, int $pinId): void
{
    if (!pinOwnedBy($db, $pinId, $origin, body())) { fail(404, 'not_found', '付箋がありません'); return; }
    $db->prepare('DELETE FROM review_pins WHERE id = ?')->execute([$pinId]);
    @unlink(__DIR__ . "/data/shot-$pinId.jpg");
    json(204);
}

/** 「使ってレビューする」の代わり：レビュー下書きとトークンを作って作品を開く */
function startReview(PDO $db): void
{
    $db->exec('INSERT INTO reviews (project_id, created_at) VALUES (1, ' . time() . ')');
    $reviewId = (int)$db->lastInsertId();
    $token = bin2hex(random_bytes(24));
    $db->prepare('INSERT INTO review_sessions (review_id, token_hash, created_at) VALUES (?,?,?)')
        ->execute([$reviewId, hash('sha256', $token), time()]);
    header('Location: ' . DEMO_WORK_URL . '?fbp_t=' . $token);
}

function showReview(PDO $db, int $reviewId): void
{
    $st = $db->prepare('SELECT * FROM review_pins WHERE review_id = ? ORDER BY id');
    $st->execute([$reviewId]);
    $pins = $st->fetchAll();
    header('Content-Type: text/html; charset=utf-8');
    $h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES);
    echo '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">';
    echo '<title>レビュー ' . $reviewId . ' の付箋（試作）</title><style>
      :root{color-scheme:light}body{font:16px/1.7 system-ui,sans-serif;max-width:1120px;margin:24px auto;padding:0 16px;color:#1f2933;background:#fff}
      .pin{border:1px solid #d9e2ec;border-radius:8px;padding:16px;margin:16px 0}
      .shot{position:relative;display:inline-block;max-width:100%}.shot img{max-width:100%;display:block;border:1px solid #d9e2ec}
      .dot{position:absolute;width:28px;height:28px;margin:-14px 0 0 -14px;border-radius:50%;background:#e8590c;color:#fff;
        font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 0 0 3px #fff}
      code{background:#f0f4f8;padding:2px 6px;border-radius:4px;word-break:break-all}</style>';
    echo '<h1>レビュー ' . $reviewId . ' の付箋（試作）</h1><p>付箋は ' . count($pins) . ' 枚です。</p>';
    foreach ($pins as $i => $p) {
        echo '<div class="pin"><p><b>' . ($i + 1) . '.</b> ' . $h($p['comment']) . '</p>';
        echo '<p>画面：<code>' . $h($p['page_path']) . '</code>　要素：<code>' . $h($p['selector']) . '</code></p>';
        if ($p['has_shot']) {
            $left = $p['viewport_w'] ? 100 * ($p['page_x'] - $p['scroll_x']) / $p['viewport_w'] : 0;
            $top = $p['viewport_h'] ? 100 * ($p['page_y'] - $p['scroll_y']) / $p['viewport_h'] : 0;
            echo '<div class="shot"><img src="/poc/shots/' . (int)$p['id'] . '.jpg" alt="付箋を貼ったときの画面">';
            echo '<span class="dot" style="left:' . round($left, 2) . '%;top:' . round($top, 2) . '%">' . ($i + 1) . '</span></div>';
        } else {
            echo '<p>スクリーンショットはありません。</p>';
        }
        echo '</div>';
    }
}

function sendShot(int $pinId): void
{
    $file = __DIR__ . "/data/shot-$pinId.jpg";
    if (!is_file($file)) { http_response_code(404); return; }
    header('Content-Type: image/jpeg');
    readfile($file);
}

function stripQuery(string $url): string
{
    $u = parse_url($url);
    if (!$u || empty($u['scheme']) || empty($u['host'])) return '';
    return $u['scheme'] . '://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '') . ($u['path'] ?? '/');
}

function clamp01(float $v): float { return max(0.0, min(1.0, $v)); }

function baseUrl(): string { return 'http://' . ($_SERVER['HTTP_HOST'] ?? 'localhost:8080'); }
