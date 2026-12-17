<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/**
 * 改善提案1回の費用を測るための、作り物の入力（docs/07_ai.mdの7章）
 *
 * 本物のレビューやコードは使わない（外部のAPIに送るため）。毎回同じ中身になるよう、乱数は使わない
 * - typical：よくある大きさ。解放済みのレビュー8件、ファイル5つ
 * - max：上限いっぱい。レビューもファイルも上限より多く渡し、PromptBuilderに削らせる
 *
 * @phpstan-import-type Project from PromptBuilder
 * @phpstan-import-type Review from PromptBuilder
 * @phpstan-import-type Behavior from PromptBuilder
 * @phpstan-import-type Repo from PromptBuilder
 */
final class CostSample
{
    public const CASES = ['typical', 'max'];

    private const ONE_FIX = [
        '登録ボタンを押したあと何も表示されず、登録できたのか分かりませんでした。完了したことが分かるメッセージがほしいです',
        '一覧の並び順が毎回変わるので、さっき見た作品を探すのに時間がかかりました。新しい順などで固定してほしいです',
        'スマートフォンで開くと、検索の入力欄がキーボードに隠れて、何を打ったのか見えませんでした',
        '画像の読み込みが遅く、最初の数秒は真っ白な画面のままでした。読み込み中であることを出してほしいです',
        'エラーのときに英語のメッセージがそのまま出て、何を直せばよいのか分かりませんでした',
    ];

    private const STUCK = [
        'メニューの「設定」がどこにあるのか分からず、しばらく探しました',
        '入力した内容が、戻るボタンを押したら消えてしまいました',
        'どのボタンを押せば保存されるのか、見た目では区別がつきませんでした',
        null,
    ];

    private const GOOD = [
        '色づかいが落ち着いていて、長く使っても目が疲れにくいと思いました',
        '最初の画面で何ができるアプリなのかがすぐに分かりました',
        null,
    ];

    private const PAGES = ['/', '/register', '/login', '/list', '/detail', '/settings', '/search', '/mypage'];

    /** @return array{project: Project, reviews: list<Review>, behavior: Behavior, repo: Repo} */
    public static function input(string $case): array
    {
        return match ($case) {
            'typical' => [
                'project' => self::project(800),
                'reviews' => self::reviews(8, 1),
                'behavior' => self::behavior(5),
                'repo' => self::repo(80, 5, 150),
            ],
            'max' => [
                'project' => self::project(3000),
                'reviews' => self::reviews(40, 6),
                'behavior' => self::behavior(8),
                'repo' => self::repo(400, 14, 500),
            ],
            default => throw new \InvalidArgumentException("caseは" . implode('、', self::CASES) . "のどれかにしてください：{$case}"),
        };
    }

    /** @return Project */
    private static function project(int $descriptionChars): array
    {
        return [
            'title' => '学食マップ',
            'summary' => '学食の混み具合と今日のメニューを見られるアプリ',
            'description' => self::repeatText('昼休みに空いている学食を探せます。混み具合は利用者の投稿から推定し、メニューは毎朝更新します。', $descriptionChars),
            'tags' => ['React', 'TypeScript', 'Firebase'],
        ];
    }

    /** @return list<Review> 新しい順 */
    private static function reviews(int $count, int $textScale): array
    {
        $reviews = [];
        for ($i = 0; $i < $count; $i++) {
            $stuck = self::STUCK[$i % count(self::STUCK)];
            $good = self::GOOD[$i % count(self::GOOD)];
            $reviews[] = [
                'id' => (string)(1000 - $i),
                'device' => $i % 3 === 0 ? 'mobile' : 'pc',
                'status' => $i % 5 === 4 ? 'planned' : 'none',
                'one_fix' => str_repeat(self::ONE_FIX[$i % count(self::ONE_FIX)], $textScale),
                'stuck_point' => $stuck === null ? null : str_repeat($stuck, $textScale),
                'good_point' => $good === null ? null : str_repeat($good, $textScale),
                'free_text' => $i % 4 === 0 ? str_repeat('全体としては使いやすく、毎日使いたいと思いました。', $textScale) : null,
                'pins' => array_map(static fn (int $n): array => [
                    'path' => self::PAGES[($i + $n) % count(self::PAGES)],
                    'selector' => 'main > section:nth-of-type(' . ($n + 1) . ') > button.primary',
                    'comment' => 'ここを押しても反応がないように見えました',
                ], range(0, $i % 3)),
                'trail' => array_map(static fn (int $n): array => [
                    'path' => self::PAGES[($i + $n) % count(self::PAGES)],
                    'seconds' => 15 + 7 * $n,
                ], range(0, 3 + $i % 3)),
            ];
        }
        return $reviews;
    }

    /** @return Behavior */
    private static function behavior(int $pages): array
    {
        $paths = array_slice(self::PAGES, 0, $pages);
        return [
            'pages' => array_map(static fn (int $i, string $p): array => [
                'path' => $p, 'sessions' => 40 - 4 * $i, 'avg_seconds' => 20 + 5 * $i, 'avg_scroll' => 30 + 8 * $i, 'exit_rate' => 0.1 + 0.05 * $i,
            ], array_keys($paths), $paths),
            'funnel' => array_map(static fn (int $i, string $p): array => [
                'path' => $p, 'reach_rate' => max(0.1, 1.0 - 0.15 * $i),
            ], array_keys($paths), $paths),
            'stuck_elements' => array_map(static fn (int $i, string $p): array => [
                'path' => $p, 'selector' => "#app > div:nth-child({$i}) > button", 'clicks' => 12 - $i,
            ], array_keys($paths), $paths),
        ];
    }

    /** @return Repo */
    private static function repo(int $treeLines, int $fileCount, int $linesPerFile): array
    {
        $tree = [];
        for ($i = 0; $i < $treeLines; $i++) {
            $tree[] = sprintf('src/%s/Component%03d.tsx', ['pages', 'components', 'hooks', 'lib'][$i % 4], $i);
        }
        $files = [];
        for ($f = 0; $f < $fileCount; $f++) {
            $lines = [];
            for ($l = 0; $l < $linesPerFile; $l++) {
                $lines[] = match ($l % 6) {
                    0 => "import { useState } from \"react\"; // {$f}-{$l}",
                    1 => "export function Section{$l}({ items }: { items: string[] }) {",
                    2 => "  const [open, setOpen] = useState(false);",
                    3 => "  return <button onClick={() => setOpen(!open)}>{items.length}件</button>;",
                    4 => '}',
                    default => '',
                };
            }
            $files[$tree[$f]] = implode("\n", $lines);
        }
        return ['tree' => $tree, 'files' => $files];
    }

    private static function repeatText(string $text, int $chars): string
    {
        return mb_substr(str_repeat($text, intdiv($chars, max(1, mb_strlen($text))) + 1), 0, $chars);
    }
}
