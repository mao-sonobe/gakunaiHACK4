# 14. 画面の担当分け

画面を3つの担当に分けて、同時に直せるようにするための表です。人もAIも、画面を直す前にここを読みます。仕事全体の分担は[13_roles.md](13_roles.md)、画面の中身は[05_screens.md](05_screens.md)にあります。

## 1. 担当

| 担当 | 範囲 | 担当する人 |
| --- | --- | --- |
| A | レビューする人の画面：作品を見て、使って、レビューする | 未定 |
| B | 作品を出した人の画面：登録する、レビューを読む、直す | 未定 |
| C | アカウントと運営の画面 | 未定 |
| 共通 | どの画面にも出る部品と、色や文字の決まり | まお（@mao-sonobe） |

共通は1人だけが変えます。1か所の変更が全部の画面に出るためです。

## 2. 画面とファイル

ファイルは`web/src/`からの場所です。Figmaの番号は、Figmaのページ「いまの画面（担当分け）」にあるフレームの名前と`node-id`です。

### A：レビューする人

| Figma | PC | スマホ | 画面（[05_screens.md](05_screens.md)） | ファイル |
| --- | --- | --- | --- | --- |
| A1 作品一覧 | `51:1488` | `51:1337` | S-01 | `pages/home/`、`components/ProjectCard.tsx` |
| A2 作品詳細 | `51:1177` | `51:1260` | S-02 | `pages/project-detail/`、`features/widget/WidgetReviewButton.tsx` |
| A3 作品の上に付箋を貼る | `51:1645` | `51:1665` | S-19 | `pages/try/`、`features/overlay/` |
| A4 レビューの入力 | `51:1685` | `51:1769` | S-09 | `pages/review-form/`、`features/reviews/PinList.tsx`、`features/reviews/PinPlace.tsx` |

作品詳細の中の更新ログ（`features/improve/UpdateTimeline.tsx`）はBです。

### B：作品を出した人

| Figma | PC | スマホ | 画面 | ファイル |
| --- | --- | --- | --- | --- |
| B1 作品の登録 | `55:1079` | `55:773` | S-06 | `pages/project-form/` |
| B2 ダッシュボード：レビュー | `55:970` | `55:867` | S-08 | `pages/dashboard/`、`features/reviews/VoiceBoard.tsx`、`features/reviews/ReviewCard.tsx` |
| B3 ダッシュボード：改善 | `51:2243` | `51:2291` | S-08 | `features/improve/` |
| B4 AI改善提案 | `55:1179` | `55:1262` | S-11 | `pages/suggestion/` |
| B5 更新ログを書く | `51:2513` | `51:2564` | S-10 | `pages/update-log-form/` |
| B8 デプロイガイド | `51:2917` | `51:3114` | S-14 | `pages/guide/DeployGuidePage.tsx` |

まだない画面：ダッシュボードのデータタブと設定タブ（S-08、#79）。

### C：アカウントと運営

| Figma | PC | スマホ | 画面 | ファイル |
| --- | --- | --- | --- | --- |
| C1 ログイン | `51:3305` | `51:3350` | S-03 | `pages/login/`、`components/ExternalLoginButtons.tsx`、`features/auth/` |
| C2 登録 | `51:3390` | `51:3444` | S-04 | `pages/register/` |
| C3 はじめてのGoogleログイン | `51:3493` | `51:3522` | S-04b | `pages/register-complete/` |
| C8 どのAIをよく使いますか（C3とC4のあいだ） | `200:1898` | `200:1995` | S-04c | `pages/welcome-ai/` |
| C4 Claudeとつなぐ許可 | `51:3546` | `51:3586` | S-12b | `pages/connect/` |
| C5 マイページ | `55:1635` | `55:1721` | S-12 | `pages/mypage/`、`features/me/` |
| C6 通知 | `51:3786` | `51:3838` | S-13 | `pages/notifications/` |
| C7 ページが見つからない | `51:3884` | `51:3907` | なし | `pages/not-found/` |

チーム登録の画面：マイページの「チーム」（S-12、`pages/mypage/TeamSection.tsx`）、チームへの招待（S-20、`pages/invite/`）、チームの仲間を招待（S-06b、`pages/team-invite/`）。招待の部品は`features/me/`。S-06の登録のあとの行き先（`pages/project-form/`の1行）だけは、この作業でS-06bに変えた。

まだない画面：運営（S-17、S-18、#81）、パスワードの再設定（S-05、#82）、利用規約とプライバシーポリシー（S-16、#75）。

アカウント情報（S-22、`pages/account/`）はCの画面です。Figmaのフレームはまだありません。ヘッダーのアカウントの丸のメニューに「アカウント情報」を足すこと（`app/Header.tsx`）と、丸にプロフィール画像を出すこと（`components/Avatar.tsx`）は、共通の担当（まお）から頼まれ、承認を得ています。ヘッダーのタブを「自分でレビューした作品」「マイページ」の2つ（はじめは「応援したい作品」）にすること（共通）と、S-01の右下の＋ボタン（`pages/home/`、A）も、それぞれの担当の承認を得ています。

### 共通

- `components/`（上の表にある`ProjectCard.tsx`と`ExternalLoginButtons.tsx`を除く）
- `app/`（ヘッダー、画面の枠、`router.tsx`）、`main.tsx`
- `index.css`と`web/tailwind.config.ts`（色、文字の大きさ、カードやボタンの形）
- `lib/`、`api/`、`features/projects/`、`features/reviews/useReviews.ts`

`router.tsx`には、新しい画面の行を足すだけなら、どの担当も触れます。ほかの行は変えません。

## 3. 直し方

1. `origin/main`の最新からブランチを切る。名前は`feat/screen-a-作業名`のように担当を入れる
2. 同じファイルを変えているプルリクエストがないか確かめる。あれば、先にその人と話す
3. 自分の担当のファイルだけを直す。画面の動きや文言の決まりが変わるときは、`docs/05_screens.md`の自分の画面の節も直す
4. 幅1324pxと390pxで見て、はみ出しや重なりがないか確かめる
5. `web/`で`npm run lint`、`npm test`、`npm run build`を通す。`web/tests/`は、直した画面に関わるところだけ変える
6. `git diff --name-only origin/main`に、担当の外のファイルが入っていないか確かめる

共通の部品を変えたくなったら、自分では変えず、共通の担当に「どの部品を、どう変えたいか、なぜか」を伝えます。その画面だけで済む見た目の違いは、自分の画面のファイルの中で指定します。

## 4. Figmaで直したものをコードに入れる

- Figmaを変えても、アプリは変わりません。直したあとにAIへ画面の名前を伝えると、Figmaを読んでコードに入れます
- 自分の担当の枠の中だけを編集します。フレームを作り直すと`node-id`が変わるので、そのときは上の表も直します
- Figmaにある作品名、人の名前、レビューの文は見本です。コードに写しません
- このリポジトリは公開なので、FigmaのURLは書きません。URLはチームの連絡で渡します

## 5. AIへの伝え方

Claude Codeをこのリポジトリのフォルダで開き、最初に1回だけ自分の担当を伝えます。AIが`CLAUDE.local.md`に書いて覚えます（Gitには入りません）。

```text
/edit-screen 私の担当はAです
```

担当を伝えておくと、AIが担当の外のファイルを変えようとしたときに自動で止まります（`.claude/hooks/screen-area.mjs`が上の表を読みます）。担当を変えるときは、同じように伝え直します。

そのあとは、直したいことだけを書きます。

```text
作品一覧のカードの説明を3行まで出して
```

Figmaで直したものを入れるときは、URLも付けます。

```text
/edit-screen FigmaのB1を直したので、コードに入れて。（FigmaのURL）
```

Claude Code以外のAIには、次のように伝えます。

```text
私は画面の担当Aです。docs/14_screen_areas.mdを読んで、Aのファイルだけを直してください。
直したいこと：
```
