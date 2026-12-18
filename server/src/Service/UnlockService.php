<?php

declare(strict_types=1);

namespace Fbp\Service;

use Fbp\Repository\SettingsRepository;
use Fbp\Repository\UnlockRepository;

/**
 * 書いたら読める（docs/08_business_rules.mdの1章）。
 * レビューの本文を返すときは、必ずReviewPresenterからここのcanRead()を通す（CLAUDE.md）
 */
final class UnlockService
{
    public const ALL = 'all_after_one';
    public const ONE = 'one_for_one';

    public function __construct(private UnlockRepository $unlocks, private SettingsRepository $settings)
    {
    }

    public function mode(): string
    {
        return $this->settings->get('unlock.mode', self::ALL) === self::ONE ? self::ONE : self::ALL;
    }

    /** 書かれた時点で解放するレビューか（1.3） @param array<string, mixed> $reviewer usersの行 */
    public function isExempt(array $reviewer): bool
    {
        $roles = (array)$this->settings->get('unlock.exempt_roles', ['admin']);
        if (in_array($reviewer['role'] ?? '', $roles, true)) {
            return true;
        }
        return ($reviewer['affiliation'] ?? '') === 'alumni' && $this->settings->get('unlock.alumni_counts', true) === false;
    }

    /**
     * 作品の解放の状態をまとめて読む（1件ずつ問い合わせないため）
     * @return array{mode: string, credits: list<int>, unlocked: array<int, true>, used: array<int, true>}
     */
    public function state(int $projectId): array
    {
        return [
            'mode' => $this->mode(),
            'credits' => $this->unlocks->credits($projectId),
            'unlocked' => $this->unlocks->unlockedIds($projectId),
            'used' => $this->unlocks->usedCreditIds($projectId),
        ];
    }

    /** 作者がこのレビューの本文を読めるか（1.4） @param array<string, mixed> $review @param array{mode: string, credits: list<int>, unlocked: array<int, true>, used: array<int, true>} $state */
    public function canRead(array $review, array $state): bool
    {
        if (($review['status'] ?? '') !== 'submitted') {
            return false;
        }
        if (isset($state['unlocked'][(int)$review['id']])) {
            return true;
        }
        return $state['mode'] === self::ALL && $state['credits'] !== [];
    }

    /**
     * 作品ページの「みんなのレビュー」を読める人か（docs/08_business_rules.mdの1.6）。
     * 学内か承認済みのOB・OGだけ。承認待ちのアカウントは学外のアドレスですぐ作れるので、
     * 作者が別のアカウントで自分の作品のレビューを読む抜け道にならないよう、読ませない
     * @param array<string, mixed>|null $viewer
     */
    public function canSeeCommunity(?array $viewer): bool
    {
        return $viewer !== null && in_array($viewer['affiliation'] ?? '', ['campus', 'alumni'], true);
    }

    /**
     * 作品ページの「みんなのレビュー」で、このレビューの本文を読めるか（docs/08_business_rules.mdの1.6）。
     * 読める人（canSeeCommunity）で、その作品のメンバーでない人だけ。メンバーは、作品ページではなくダッシュボードで、解放のルールどおりに読む
     * @param array<string, mixed> $review @param array<string, mixed>|null $viewer
     */
    public function canReadInComments(array $review, ?array $viewer, bool $viewerIsMember): bool
    {
        return $this->canSeeCommunity($viewer) && !$viewerIsMember && ($review['status'] ?? '') === 'submitted';
    }

    /** 画面に出す残りのクレジット（全解放方式はクレジットの数、1対1方式は未使用の数） @param array{mode: string, credits: list<int>, unlocked: array<int, true>, used: array<int, true>} $state */
    public function availableCredits(array $state): int
    {
        if ($state['mode'] === self::ALL) {
            return count($state['credits']);
        }
        return count(array_filter($state['credits'], static fn (int $c) => !isset($state['used'][$c])));
    }

    /**
     * 提出の直後、トランザクションの中で呼ぶ（docs/04_api.mdのPOST /reviews/{id}/submitの3）
     * @param array<string, mixed> $review 提出したレビュー
     * @param array<string, mixed> $reviewer 書いた人（usersの行）
     * @param list<int> $reviewerProjects 書いた人がメンバーになっている作品
     * @return array<int, int> 1対1方式で新しく解放した件数（作品ID => 件数）
     */
    public function afterSubmit(array $review, array $reviewer, bool $gotCredit, array $reviewerProjects): array
    {
        $reviewId = (int)$review['id'];
        $projectId = (int)$review['project_id'];
        if ($this->isExempt($reviewer)) {
            $this->unlocks->insert($reviewId, $projectId, 'exempt', null);
        }
        if ($this->mode() === self::ALL) {
            // 読めるようになった時点で保存し、あとでクレジットがなくなっても読めたままにする（1.6）
            $this->keepReadable($projectId);
            if ($gotCredit) {
                array_map($this->keepReadable(...), $reviewerProjects);
            }
            return [];
        }
        $unlocked = [];
        // B. 作品に新しいレビューが届いた：未使用のクレジットがあればすぐ解放する
        $unlocked[$projectId] = $this->useCreditsFor($projectId);
        // A. 書いた人がクレジットを得た：その人が入っている各作品で、いちばん古い未解放を1件解放する
        if ($gotCredit) {
            foreach ($reviewerProjects as $p) {
                if ($p !== $projectId) {
                    $unlocked[$p] = $this->useCreditsFor($p);
                }
            }
        }
        return array_filter($unlocked);
    }

    /**
     * 全解放方式で今読めているレビューを、解放済みとして保存する（1.6）。
     * クレジットが減る操作（レビューの非表示、メンバーを外す）の前にも呼ぶ
     */
    public function keepReadable(int $projectId): void
    {
        if ($this->mode() === self::ALL && $this->unlocks->credits($projectId) !== []) {
            $this->unlocks->insertAll($projectId, 'all_mode');
        }
    }

    /** 未使用のクレジットを、古い順に未解放のレビューへ割り当てる。解放した件数を返す */
    private function useCreditsFor(int $projectId): int
    {
        $count = 0;
        $used = $this->unlocks->usedCreditIds($projectId);
        foreach ($this->unlocks->credits($projectId) as $credit) {
            if (isset($used[$credit])) {
                continue;
            }
            $target = $this->unlocks->oldestLocked($projectId);
            if ($target === null) {
                return $count;
            }
            $this->unlocks->insert($target, $projectId, 'credit', $credit);
            $count++;
        }
        return $count;
    }
}
