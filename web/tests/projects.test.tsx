import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { ProjectDetail, ProjectSummary } from "../src/api/types";
import { checkProjectInput } from "../src/pages/project-form/ProjectFormPage";
import { guestMe, mockFetch, renderAt, sampleUser } from "./helpers";

const summary: ProjectSummary = {
  id: "12",
  slug: "ofukuro",
  title: "おふくろの味",
  summary: "家庭の味をレシピとして残すアプリ",
  deploy_url: "https://ofukuro.example.app",
  thumbnail_url: null,
  tags: [{ slug: "react", name: "React" }],
  origin: { type: "hackathon", label: "第4回学内ハッカソン" },
  review_count: 4,
  last_activity_at: null,
  widget_connected: false,
  members: [{ id: "3", display_name: "まお" }],
};
const tags = [
  { id: "1", slug: "react", name: "React", category: "framework" },
  { id: "2", slug: "php", name: "PHP", category: "language" },
];
const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });

describe("S-01 作品一覧", () => {
  it("ログインしていると、タブは自分でレビューした作品とマイページの2つで、右下の＋から作品を登録できる", async () => {
    mockFetch({
      "GET /auth/me": () => ({
        status: 200,
        body: { data: { user: sampleUser, csrf_token: "t" } },
      }),
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }),
      "GET /projects?sort=recommended": () => ({ status: 200, body: { data: [summary] } }),
    });
    renderAt("/");
    // ヘッダーのメニューの「作品を登録」とは別に、右下に＋だけのボタンを出す
    const adds = await screen.findAllByRole("link", { name: "作品を登録" });
    const add = adds.find((a) => a.getAttribute("aria-label") === "作品を登録");
    expect(add).toHaveAttribute("href", "/projects/new");
    expect(add?.textContent).toBe("");
    const nav = screen.getByRole("navigation", { name: "メイン" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => a.textContent),
    ).toEqual(["自分でレビューした作品", "マイページ"]);
    // 作品の一覧へはロゴで戻る
    expect(screen.getByRole("link", { name: "学内フィードバック" })).toHaveAttribute("href", "/");
  });

  it("ログインしていなければ、タブと右下の＋は出さない", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects?sort=recommended": () => ({ status: 200, body: { data: [summary] } }),
    });
    renderAt("/");
    await screen.findByRole("link", { name: "おふくろの味" });
    expect(screen.queryByRole("navigation", { name: "メイン" })).toBeNull();
    expect(screen.queryByRole("link", { name: "作品を登録" })).toBeNull();
  });

  it("おすすめ順に並べ、理由のラベルと作った人を出す", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects?sort=recommended": () => ({
        status: 200,
        body: {
          data: [
            { ...summary, reason: "no_reviews" },
            { ...summary, id: "13", slug: "kakeibo", title: "家計簿", reason: "improving" },
          ],
        },
      }),
    });
    renderAt("/");
    const card = (await screen.findByRole("link", { name: "おふくろの味" })).closest("li")!;
    expect(within(card).getByText("まだレビューがありません")).toBeInTheDocument();
    expect(within(card).getByText("まお")).toBeInTheDocument();
    expect(screen.getByText("レビューをもとに直しています")).toBeInTheDocument();
    expect(screen.getByText("2件")).toBeInTheDocument();
    // 並び替えと技術タグの絞り込みは置かない
    expect(screen.queryByRole("button", { name: "新着" })).not.toBeInTheDocument();
    expect(screen.queryByText("技術タグ")).not.toBeInTheDocument();
  });

  it("「絞り込み」で出どころを選ぶと、その作品だけにして、外せる", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects?sort=recommended": () => ({ status: 200, body: { data: [summary] } }),
      "GET /projects?sort=recommended&origin=class": () => ({ status: 200, body: { data: [] } }),
    });
    const router = renderAt("/");
    await screen.findByRole("link", { name: "おふくろの味" });
    await userEvent.click(screen.getByRole("button", { name: /^絞り込み/ }));
    await userEvent.click(screen.getByRole("radio", { name: "授業課題" }));

    expect(await screen.findByText("この条件に合う作品はありません。")).toBeInTheDocument();
    expect(router.state.location.search).toBe("?origin=class");
    expect(calls.map((c) => c.key)).toContain("GET /projects?sort=recommended&origin=class");
    expect(screen.getByText("授業課題の作品")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /絞り込み\s*（授業課題）/ })).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("button", { name: "絞り込みを外す" })[0]);
    expect(await screen.findByRole("link", { name: "おふくろの味" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("");
  });

  it("打つとアカウントと作品の候補を出し、アカウントを選ぶとその人の作品だけにする", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects?sort=recommended": () => ({ status: 200, body: { data: [summary] } }),
      "GET /users?q=%E3%81%BE": () => ({
        status: 200,
        body: { data: [{ id: "3", display_name: "まお", project_count: 2 }] },
      }),
      "GET /projects?sort=recommended&q=%E3%81%BE&limit=3": () => ({
        status: 200,
        body: { data: [summary] },
      }),
      "GET /projects?sort=recommended&user=3": () => ({ status: 200, body: { data: [summary] } }),
    });
    const router = renderAt("/");
    const user = userEvent.setup();
    await user.type(await screen.findByPlaceholderText("作品の名前やアカウントで探す"), "ま");
    const account = await screen.findByRole("button", { name: /まお\s*作品2件/ });
    expect(screen.getByRole("button", { name: /おふくろの味/ })).toBeInTheDocument();
    await user.click(account);
    await waitFor(() => expect(router.state.location.search).toBe("?user=3"));
    expect(await screen.findByText("まおさんの作品")).toBeInTheDocument();
    expect(calls.map((c) => c.key)).toContain("GET /projects?sort=recommended&user=3");
  });

  it("Enterで作品名と概要で絞り込み、続きがあれば「もっと見る」で足す", async () => {
    const page = (title: string, next: string | null) => () => ({
      status: 200,
      body: { data: [{ ...summary, id: title, slug: title, title }], meta: { next_cursor: next } },
    });
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects?sort=recommended": page("a", null),
      "GET /projects?sort=recommended&q=%E5%91%B3": page("b", "c2"),
      "GET /projects?sort=recommended&q=%E5%91%B3&cursor=c2": page("c", null),
      "GET /users?q=%E5%91%B3": () => ({ status: 200, body: { data: [] } }),
      "GET /projects?sort=recommended&q=%E5%91%B3&limit=3": () => ({
        status: 200,
        body: { data: [] },
      }),
    });
    renderAt("/");
    const user = userEvent.setup();
    await user.type(
      await screen.findByPlaceholderText("作品の名前やアカウントで探す"),
      "味{Enter}",
    );
    await user.click(await screen.findByRole("button", { name: "もっと見る" }));
    expect(await screen.findByRole("link", { name: "c" })).toBeInTheDocument();
    expect(screen.getByText("「味」を含む作品")).toBeInTheDocument();
    expect(screen.getByText("2件")).toBeInTheDocument();
  });

  it("作品がないときは、登録をすすめる", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [] } }),
      "GET /projects?sort=recommended": () => ({ status: 200, body: { data: [] } }),
    });
    renderAt("/");
    expect(
      await screen.findByText("まだ作品がありません。最初の作品を登録しましょう。"),
    ).toBeInTheDocument();
  });
});

describe("おまかせで選ぶ（レビューを書く）", () => {
  const other = {
    ...summary,
    id: "20",
    slug: "kakeibo",
    title: "家計簿",
    reason: "no_reviews" as const,
    members: [{ id: "9", display_name: "りか" }],
  };
  const third = { ...other, id: "21", slug: "map", title: "新歓マップ", reason: null };
  const reviewed = { ...other, id: "22", slug: "done", title: "送った作品" };

  it("自分の作品とレビューを送った作品を除いて1つ選び、ほかの作品に替えられる", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [] } }),
      "GET /projects?sort=recommended": () => ({
        status: 200,
        body: { data: [summary, reviewed, other, third] },
      }),
      "GET /me/supported-projects": () => ({ status: 200, body: { data: [reviewed] } }),
    });
    const router = renderAt("/");
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole("link", { name: "レビューを書く" }))[0]!);
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByRole("heading", { name: "家計簿" })).toBeInTheDocument();
    expect(within(sheet).getByText("まだレビューが届いていない作品です")).toBeInTheDocument();
    expect(within(sheet).getByText("つくった人：りか")).toBeInTheDocument();

    await user.click(within(sheet).getByRole("button", { name: "ほかの作品にする" }));
    expect(within(sheet).getByRole("heading", { name: "新歓マップ" })).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "ほかの作品にする" }));
    expect(within(sheet).getByRole("heading", { name: "家計簿" })).toBeInTheDocument();

    await user.click(within(sheet).getByRole("button", { name: "閉じる" }));
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ログインしていなければ、ログインへ送る", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects?sort=recommended": () => ({ status: 200, body: { data: [] } }),
    });
    const router = renderAt("/?pick=1");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});

describe("S-21 自分でレビューした作品", () => {
  it("レビューした作品に、自分のレビューのようす（いつ、作者の対応）を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [] } }),
      "GET /me/supported-projects": () => ({ status: 200, body: { data: [summary] } }),
      "GET /me/reviews": () => ({
        status: 200,
        body: {
          data: [
            {
              id: "7",
              project: { slug: summary.slug, title: summary.title },
              status: "submitted",
              submitted_at: new Date(Date.now() - 3 * 86400000).toISOString(),
              author_status: "done",
              helpful_count: 1,
              led_to_update: true,
            },
          ],
          meta: { written: 1, helpful: 1, led_to_update: 1, improved_projects: 1 },
        },
      }),
    });
    renderAt("/supporting");
    expect(
      await screen.findByRole("heading", { name: "自分でレビューした作品" }),
    ).toBeInTheDocument();
    const card = (await screen.findByRole("link", { name: summary.title })).closest("li")!;
    expect(await within(card).findByText("作者の対応：対応した")).toBeInTheDocument();
    expect(within(card).getByText("3日前にレビュー")).toBeInTheDocument();
    expect(within(card).getByText("更新につながった")).toBeInTheDocument();
  });

  it("ないときはレビューを書くをすすめる", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [] } }),
      "GET /me/supported-projects": () => ({ status: 200, body: { data: [] } }),
      "GET /me/reviews": () => ({ status: 200, body: { data: [] } }),
    });
    renderAt("/supporting");
    expect(await screen.findByText("まだレビューした作品はありません。")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "自分でレビューした作品" })[0]).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

describe("ヘッダーの通知の一覧", () => {
  it("ベルを押すと、読めないレビューの案内と通知を吹き出しで出し、既読にする", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects?sort=recommended": () => ({ status: 200, body: { data: [] } }),
      "GET /notifications": () => ({
        status: 200,
        body: {
          data: [
            {
              id: "1",
              type: "review.received",
              text: "新しいレビューが届きました",
              link: "/projects/ofukuro/dashboard",
              read: false,
              created_at: new Date().toISOString(),
            },
          ],
          meta: { unread_count: 1 },
        },
      }),
      "GET /me/unlock-status": () => ({
        status: 200,
        body: {
          data: [
            {
              project_slug: "ofukuro",
              project_title: "おふくろの味",
              locked_count: 2,
              unlocked_count: 0,
              next_action: "ほかの作品にレビューを1件書くと読めます。",
            },
          ],
        },
      }),
      "POST /notifications/read": () => ({ status: 200, body: { data: { unread_count: 0 } } }),
    });
    renderAt("/");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "通知（未読1件）" }));
    expect(
      await screen.findByText("「おふくろの味」に、まだ読めないレビューが2件届いています。"),
    ).toBeInTheDocument();
    expect(screen.getByText("ほかの作品にレビューを1件書くと読めます。")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "新しいレビューが届きました" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "レビューを書いて読む" }).getAttribute("href")).toBe(
      "/?pick=1",
    );
    await waitFor(() => expect(calls.map((c) => c.key)).toContain("POST /notifications/read"));
  });
});

describe("S-02 作品詳細", () => {
  it("作品の情報と、作品を開くリンクを出す。メンバーでなければ編集は出さない", async () => {
    const detail: ProjectDetail = {
      ...summary,
      description: "## 何ができるか\nレシピを残せます",
      repo_url: null,
      visibility: "public",
      my_role: null,
    };
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: detail } }),
    });
    renderAt("/projects/ofukuro");
    expect(await screen.findByRole("heading", { name: "おふくろの味" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /作品を開く/ })).toHaveAttribute(
      "href",
      "https://ofukuro.example.app",
    );
    expect(screen.queryByRole("link", { name: "作品を編集する" })).not.toBeInTheDocument();
  });

  it("ない作品は「ページが見つかりません」を出す", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /projects/nothing": () => ({
        status: 404,
        body: { error: { code: "not_found", message: "見つかりません" } },
      }),
    });
    renderAt("/projects/nothing");
    expect(await screen.findByText("ページが見つかりません")).toBeInTheDocument();
  });
});

describe("S-06 作品の登録", () => {
  it("ログインしていなければ、ログインへ送る", async () => {
    mockFetch({ "GET /auth/me": guestMe });
    const router = renderAt("/projects/new");
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });

  it("送る前に分かる間違いを、項目ごとに出す", () => {
    const e = checkProjectInput({
      title: " ",
      summary: "",
      description: "",
      deploy_url: "http://x.example",
      repo_url: "https://gitlab.com/a/b",
      tag_ids: [],
      origin_type: "hackathon",
      origin_label: "",
      visibility: "public",
    });
    // 技術タグは任意
    expect(Object.keys(e).sort()).toEqual(["deploy_url", "repo_url", "summary", "title"].sort());
  });

  it("GitHubのリポジトリは必須にする", () => {
    const e = checkProjectInput({
      title: "おふくろの味",
      summary: "家庭の味",
      description: "",
      deploy_url: "https://ofukuro.example.app",
      repo_url: " ",
      tag_ids: [],
      origin_type: "hackathon",
      origin_label: "",
      visibility: "public",
    });
    expect(e).toEqual({ repo_url: "GitHubのリポジトリのURLを入力してください" });
  });

  it("登録できたらウィジェットの設定へ移る。サーバーの入力エラーは項目の下に出す", async () => {
    let n = 0;
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /tags": () => ({ status: 200, body: { data: tags } }),
      "POST /projects": () =>
        ++n === 1
          ? {
              status: 422,
              body: {
                error: {
                  code: "validation_failed",
                  message: "入力内容を確認してください",
                  fields: { title: "1〜80文字で入力してください" },
                },
              },
            }
          : {
              status: 201,
              body: {
                data: {
                  ...summary,
                  description: null,
                  repo_url: null,
                  visibility: "public",
                  my_role: "owner",
                },
              },
            },
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: {
          data: {
            ...summary,
            description: null,
            repo_url: null,
            visibility: "public",
            my_role: "owner",
          },
        },
      }),
    });
    const router = renderAt("/projects/new");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/作品名/), "おふくろの味");
    await user.type(screen.getByLabelText(/概要/), "家庭の味をレシピとして残すアプリ");
    await user.type(screen.getByLabelText(/デプロイ先URL/), "https://ofukuro.example.app");
    await user.type(screen.getByLabelText(/GitHubリポジトリ/), "https://github.com/mao/ofukuro");
    await user.click(await screen.findByRole("checkbox", { name: "React" }));
    await user.click(screen.getByRole("button", { name: "登録する" }));

    const title = screen.getByLabelText(/作品名/);
    await waitFor(() => expect(title).toHaveAccessibleDescription("1〜80文字で入力してください"));

    await user.click(screen.getByRole("button", { name: "登録する" }));
    // 登録のあとは、チームの仲間を招待する画面（S-06b）へ進む
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/invite"));
    const sent = JSON.parse(String(calls.find((c) => c.key === "POST /projects")?.init?.body));
    expect(sent.tag_ids).toEqual(["1"]);
    expect(sent.origin_type).toBe("hackathon");
  });
});

describe("S-14 デプロイガイド", () => {
  it("ログインしていなくても、止まる条件と公式の手順が読める", async () => {
    mockFetch({ "GET /auth/me": guestMe });
    renderAt("/guide/deploy");
    expect(await screen.findByRole("heading", { name: "デプロイガイド" })).toBeInTheDocument();
    expect(screen.getByText(/15分アクセスがないと休み/)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "公式の手順を見る" })).toHaveLength(8);
  });
});
