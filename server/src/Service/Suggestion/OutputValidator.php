<?php

declare(strict_types=1);

namespace Fbp\Service\Suggestion;

/**
 * AIの出力（改善候補のJSON）を検証して、保存できる形にそろえる（docs/07_ai.mdの4.3・4.4）
 * AIは入力にないレビューIDやファイルを作ることがあるので、形が正しくても中身を入力と突き合わせる
 *
 * 文字数と件数の上限は、JSONスキーマとai_suggestion_itemsの列の長さで決まる値なので、
 * 運営が変える設定値（settings）ではなく定数にしている
 */
final class OutputValidator
{
    private const MIN_ITEMS = 1;
    private const MAX_ITEMS = 7;
    private const MAX_OVERALL_LENGTH = 400;
    private const MAX_TITLE_LENGTH = 120;
    private const MAX_RATIONALE_LENGTH = 800;
    private const MAX_EVIDENCE_BEHAVIOR_LENGTH = 400;
    private const MAX_CONSISTENCY_NOTE_LENGTH = 300;
    private const MAX_RELATED_FILES = 8;
    private const MIN_STEPS = 1;
    private const MAX_STEPS = 8;
    private const MAX_STEP_LENGTH = 300;
    private const MAX_PROMPT_LENGTH = 2000;
    private const CONSISTENCY_VALUES = ['consistent', 'not_reached', 'unclear'];
    private const EFFORT_VALUES = ['S', 'M', 'L'];
    private const REQUIRED_KEYS = [
        'title', 'rationale', 'evidence_review_ids', 'consistency',
        'related_files', 'steps', 'prompt', 'effort',
    ];

    /**
     * @param list<string> $inputReviewIds 入力に入れたレビューのID
     * @param list<string> $repoFiles ファイル構成にあるパス（リポジトリを読めなかったときは空）
     * @return array{overall: ?string, items: list<array<string, mixed>>}
     * @throws InvalidOutputException
     */
    public function validate(string $rawOutput, array $inputReviewIds, array $repoFiles): array
    {
        $decoded = json_decode($rawOutput, true);
        if (!is_array($decoded)) {
            throw new InvalidOutputException(['JSONとして読めません。JSONだけを出力してください']);
        }

        $errors = [];
        $overall = $decoded['overall'] ?? null;
        if ($overall !== null) {
            $errors = $this->stringErrors($overall, 'overall', self::MAX_OVERALL_LENGTH);
        }

        $items = $decoded['items'] ?? null;
        if (!is_array($items) || !array_is_list($items)) {
            $errors[] = 'itemsは配列にしてください';
        } elseif (count($items) < self::MIN_ITEMS || count($items) > self::MAX_ITEMS) {
            $errors[] = sprintf('itemsは%d〜%d件にしてください', self::MIN_ITEMS, self::MAX_ITEMS);
        } else {
            foreach ($items as $index => $item) {
                $errors = array_merge($errors, $this->itemErrors($item, "items[{$index}]"));
            }
        }

        // エラーは1つで止めずに全部集める。AIに直してもらうとき、まとめて伝えるため
        if ($errors !== []) {
            throw new InvalidOutputException($errors);
        }

        $cleanItems = [];
        foreach ($items as $index => $item) {
            // AIが出した順番を優先度の順位として保存する
            $cleanItems[] = $this->clean($item, $index + 1, $inputReviewIds, $repoFiles);
        }
        return ['overall' => $overall, 'items' => $cleanItems];
    }

    /** @return list<string> */
    private function itemErrors(mixed $item, string $label): array
    {
        if (!is_array($item)) {
            return ["{$label}はオブジェクトにしてください"];
        }

        $missing = [];
        foreach (self::REQUIRED_KEYS as $key) {
            if (!array_key_exists($key, $item)) {
                $missing[] = "{$label}.{$key}がありません";
            }
        }
        if ($missing !== []) {
            return $missing;
        }

        $errors = array_merge(
            $this->stringErrors($item['title'], "{$label}.title", self::MAX_TITLE_LENGTH),
            $this->stringErrors($item['rationale'], "{$label}.rationale", self::MAX_RATIONALE_LENGTH),
            $this->stringErrors($item['prompt'], "{$label}.prompt", self::MAX_PROMPT_LENGTH),
            $this->enumErrors($item['consistency'], "{$label}.consistency", self::CONSISTENCY_VALUES),
            $this->enumErrors($item['effort'], "{$label}.effort", self::EFFORT_VALUES),
            $this->stringListErrors($item['evidence_review_ids'], "{$label}.evidence_review_ids", 0, null, null),
            $this->stringListErrors($item['related_files'], "{$label}.related_files", 0, self::MAX_RELATED_FILES, null),
            $this->stringListErrors($item['steps'], "{$label}.steps", self::MIN_STEPS, self::MAX_STEPS, self::MAX_STEP_LENGTH),
        );
        if (isset($item['evidence_behavior'])) {
            $errors = array_merge($errors, $this->stringErrors($item['evidence_behavior'], "{$label}.evidence_behavior", self::MAX_EVIDENCE_BEHAVIOR_LENGTH));
        }
        if (isset($item['consistency_note'])) {
            $errors = array_merge($errors, $this->stringErrors($item['consistency_note'], "{$label}.consistency_note", self::MAX_CONSISTENCY_NOTE_LENGTH));
        }
        return $errors;
    }

    /** @return list<string> */
    private function stringErrors(mixed $value, string $label, int $maxLength): array
    {
        if (!is_string($value)) {
            return ["{$label}は文字列にしてください"];
        }
        // 日本語の文字数で数えるためmb_strlenを使う
        if (mb_strlen($value) > $maxLength) {
            return ["{$label}は{$maxLength}字以内にしてください"];
        }
        return [];
    }

    /**
     * @param list<string> $allowed
     * @return list<string>
     */
    private function enumErrors(mixed $value, string $label, array $allowed): array
    {
        if (!in_array($value, $allowed, true)) {
            return ["{$label}は" . implode('、', $allowed) . 'のどれかにしてください'];
        }
        return [];
    }

    /** @return list<string> */
    private function stringListErrors(mixed $value, string $label, int $minCount, ?int $maxCount, ?int $maxLength): array
    {
        if (!is_array($value) || !array_is_list($value)) {
            return ["{$label}は配列にしてください"];
        }
        if (count($value) < $minCount) {
            return ["{$label}は{$minCount}件以上にしてください"];
        }
        if ($maxCount !== null && count($value) > $maxCount) {
            return ["{$label}は{$maxCount}件以内にしてください"];
        }

        $errors = [];
        foreach ($value as $index => $element) {
            if (!is_string($element)) {
                $errors[] = "{$label}[{$index}]は文字列にしてください";
            } elseif ($maxLength !== null && mb_strlen($element) > $maxLength) {
                $errors[] = "{$label}[{$index}]は{$maxLength}字以内にしてください";
            }
        }
        return $errors;
    }

    /**
     * @param array<string, mixed> $item
     * @param list<string> $inputReviewIds
     * @param list<string> $repoFiles
     * @return array<string, mixed>
     */
    private function clean(array $item, int $rank, array $inputReviewIds, array $repoFiles): array
    {
        return [
            'rank' => $rank,
            'title' => $item['title'],
            'rationale' => $item['rationale'],
            'evidence_review_ids' => $this->onlyKnown($item['evidence_review_ids'], $inputReviewIds),
            'evidence_behavior' => $item['evidence_behavior'] ?? null,
            'consistency' => $item['consistency'],
            'consistency_note' => $item['consistency_note'] ?? null,
            'related_files' => $this->onlyKnown($item['related_files'], $repoFiles),
            'steps' => $item['steps'],
            'prompt' => $item['prompt'],
            'effort' => $item['effort'],
        ];
    }

    /**
     * 入力に実在するものだけを残す（AIの作り話を保存しないため）
     *
     * @param list<string> $values
     * @param list<string> $known
     * @return list<string>
     */
    private function onlyKnown(array $values, array $known): array
    {
        return array_values(array_unique(array_intersect($values, $known)));
    }
}
