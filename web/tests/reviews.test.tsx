import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { MyReview, ProjectDetail, ProjectReview } from "../src/api/types";
import { checkReviewInput } from "../src/pages/review-form/ReviewFormPage";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });

const project: ProjectDetail = {
  id: "12",
  slug: "ofukuro",
  title: "おふくろの味",
  summary: "家庭の味をレシピとして残すアプリ",
  deploy_url: "https://ofukuro.example.app",
  thumbnail_url: null,
  tags: [],
  origin: { type: "hackathon", label: null },
  review_count: 2,
  last_activity_at: null,
  widget_connected: false,
  members: [{ id: "9", display_name: "けん" }],
  description: null,
  repo_url: null,
  visibility: "public",
  my_role: null,
};

const draft: MyReview = {
  id: "120",
  project_id: "12",
  project: {
    slug: "ofukuro",
    title: "おふくろの味",
    deploy_url: project.deploy_url,
    thumbnail_url: null,
  },
  status: "draft",
  one_fix: "",
  stuck_point: "",
  good_point: "",
  free_text: "",
  is_anonymous: false,
  submitted_at: null,
  editable_until: null,
};

const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));

describe("S-02 からレビューを始める", () => {
  it("作者でなければボタンが出て、押すと下書きを作ってフォームへ移る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: {
          data: [
            {
              id: "1",
              submitted_at: "2026-12-12T03:00:00.000Z",
              good_point_teaser: "色が見やすい",
            },
            { id: "2", submitted_at: "2026-12-12T03:00:00.000Z", good_point_teaser: "" },
          ],
          meta: { count: 2 },
        },
      }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft } }),
    });
    const router = renderAt("/projects/ofukuro");
    // 作者以外には、良かったところの冒頭だけを見せる（空のものは出さない）
    const teasers = await screen.findByRole("list", { name: "良かったところ（冒頭）" });
    expect(within(teasers).getAllByRole("listitem")).toHaveLength(1);
    expect(within(teasers).getByText("色が見やすい")).toBeInTheDocument();
    await userEvent
      .setup()
      .click(await screen.findByRole("link", { name: "フォームでレビューする" }));
    expect(
      await screen.findByRole("heading", { name: "おふくろの味へのレビュー" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/reviews/120/edit");
    expect(calls.filter((c) => c.key === "POST /projects/ofukuro/reviews")).toHaveLength(1);
  });

  it("ウィジェットがつながっていれば、作品を付箋つきで開き、仕上げるリンクを出す", async () => {
    const tab = { opener: window, location: { replace: vi.fn() }, close: vi.fn() };
    vi.stubGlobal(
      "open",
      vi.fn(() => tab),
    );
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, widget_connected: true } },
      }),
      "POST /projects/ofukuro/review-sessions": () => ({
        status: 201,
        body: {
          data: { review_id: "120", open_url: "https://o.example/?fbp_t=x", expires_at: "" },
        },
      }),
    });
    renderAt("/projects/ofukuro");
    // ログインの確認が終わってから押す
    await screen.findByRole("button", { name: "ログアウト" });
    await userEvent
      .setup()
      .click(await screen.findByRole("button", { name: "使ってレビューする" }));
    expect(await screen.findByRole("link", { name: "レビューを仕上げる" })).toHaveAttribute(
      "href",
      "/reviews/120/edit",
    );
    expect(tab.location.replace).toHaveBeenCalledWith("https://o.example/?fbp_t=x");
    expect(tab.opener).toBeNull();
  });

  it("作者には、レビューを書くボタンの代わりにダッシュボードへのリンクを出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, my_role: "owner" } },
      }),
    });
    renderAt("/projects/ofukuro");
    expect(await screen.findByRole("link", { name: /ダッシュボード/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "フォームでレビューする" })).toBeNull();
  });
});

describe("S-09 レビューの作成", () => {
  it("送る前に、必須の欄とどちらか1つの欄を確かめる", () => {
    const e = checkReviewInput({
      one_fix: " ",
      stuck_point: "",
      good_point: "",
      free_text: "",
      is_anonymous: false,
    });
    expect(Object.keys(e).sort()).toEqual(["one_fix", "stuck_point"]);
    expect(
      checkReviewInput({
        one_fix: "a",
        stuck_point: "",
        good_point: "b",
        free_text: "",
        is_anonymous: false,
      }),
    ).toEqual({});
  });

  it("作品の情報が返ってこなくても、フォームを使える", async () => {
    const { project: _omit, ...bare } = draft;
    void _omit;
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: bare } }),
    });
    renderAt("/reviews/120/edit");
    expect(await screen.findByRole("heading", { name: "レビューを書く" })).toBeInTheDocument();
    expect(screen.getByLabelText(/1つ直すなら/)).toBeInTheDocument();
  });

  it("入力が止まって2秒たつと下書きを保存する", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: draft } }),
      "PATCH /reviews/120": (init) => ({
        status: 200,
        body: { data: { ...draft, ...body(init) } },
      }),
    });
    renderAt("/reviews/120/edit");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/1つ直すなら/), "登録ボタンの反応がない");
    expect(calls.some((c) => c.key === "PATCH /reviews/120")).toBe(false);
    expect(await screen.findByText("保存しました", {}, { timeout: 3500 })).toBeInTheDocument();
    const saves = calls.filter((c) => c.key === "PATCH /reviews/120");
    expect(saves).toHaveLength(1);
    expect(body(saves[0].init).one_fix).toBe("登録ボタンの反応がない");
  });

  it("確認してから提出し、お礼とレビューを待っている作品を出す", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: draft } }),
      "PATCH /reviews/120": (init) => ({
        status: 200,
        body: { data: { ...draft, ...body(init) } },
      }),
      "POST /reviews/120/submit": () => ({
        status: 200,
        body: { data: { ...draft, status: "submitted", editable_until: "2026-12-17T00:00:00Z" } },
      }),
      "GET /recommendations/review-targets": () => ({
        status: 200,
        body: { data: [project, { ...project, slug: "kakeibo", title: "かけいぼ" }] },
      }),
    });
    renderAt("/reviews/120/edit");
    const user = userEvent.setup();
    await user.type(
      await screen.findByLabelText(/1つ直すなら/),
      "登録ボタンを押しても何も表示されない",
    );
    await user.type(screen.getByLabelText(/^良かったところ/), "色が見やすい");
    await user.click(screen.getByRole("button", { name: "提出する" }));

    expect(
      await screen.findByRole("heading", { name: "ありがとうございます" }),
    ).toBeInTheDocument();
    // 提出の前に、最後の入力を保存している
    const keys = calls.map((c) => c.key);
    expect(keys.lastIndexOf("PATCH /reviews/120")).toBeLessThan(
      keys.indexOf("POST /reviews/120/submit"),
    );
    // 提出した作品自体はすすめない
    expect(await screen.findByRole("link", { name: "かけいぼ" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "おふくろの味" })).toBeNull();
  });

  it("サーバーの入力エラーを欄の下に出す", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: draft } }),
      "PATCH /reviews/120": () => ({ status: 200, body: { data: draft } }),
      "POST /reviews/120/submit": () => ({
        status: 422,
        body: {
          error: {
            code: "validation_failed",
            message: "入力内容を確認してください",
            fields: { one_fix: "20字以上で書いてください" },
          },
        },
      }),
    });
    renderAt("/reviews/120/edit");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/1つ直すなら/), "短い");
    await user.type(screen.getByLabelText(/^詰まったところ/), "迷った");
    await user.click(screen.getByRole("button", { name: "提出する" }));
    expect(await screen.findByText("20字以上で書いてください")).toBeInTheDocument();
    expect(screen.getByLabelText(/1つ直すなら/)).toHaveAttribute("aria-invalid", "true");
  });
});

describe("S-08 レビュータブ", () => {
  const reviews: ProjectReview[] = [
    {
      id: "88",
      locked: false,
      reviewer: { id: null, display_name: "匿名" },
      submitted_at: "2026-12-12T03:00:00.000Z",
      one_fix: "登録のあと何も表示されない",
      stuck_point: null,
      good_point: "色が見やすい",
      free_text: null,
      category: null,
      device_type: "mobile",
      pins: [
        {
          id: "301",
          page_path: "/register",
          comment: "ここを押しても反応がない",
          screenshot_url: null,
          page_x: 1,
          page_y: 1,
          viewport_w: 390,
          viewport_h: 844,
        },
      ],
      helpful: false,
      author_status: "none",
      behavior: { reached_pages: ["/", "/register"], duration_sec: 312 },
    },
    {
      id: "91",
      locked: true,
      submitted_at: "2026-12-13T08:00:00.000Z",
      teaser: "トップの説明文が",
      pin_count: 2,
    },
  ];

  it("読めるレビューと読めないレビューを分けて出し、役に立ったを付けられる", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, my_role: "owner" } },
      }),
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: {
          data: reviews,
          meta: {
            unlock: {
              mode: "one_for_one",
              locked_count: 1,
              available_credits: 0,
              next_action: "他の作品に1件レビューを書くと、もう1件読めます",
            },
          },
        },
      }),
      "PUT /reviews/88/helpful": () => ({ status: 204 }),
    });
    renderAt("/projects/ofukuro/dashboard");
    expect(await screen.findByText(/読めるレビュー1件／届いたレビュー2件/)).toBeInTheDocument();
    expect(screen.getByText(/もう1件読めます/)).toBeInTheDocument();
    expect(
      within(screen.getByRole("main")).getByRole("link", { name: "レビューを書く" }),
    ).toHaveAttribute("href", "/?sort=needs_review");

    const card = screen.getByText("登録のあと何も表示されない").closest("article")!;
    expect(within(card).getByText("匿名")).toBeInTheDocument();
    expect(within(card).getByText(/\/ → \/register（5分12秒）/)).toBeInTheDocument();
    expect(screen.getByText("まだ読めません")).toBeInTheDocument();
    expect(screen.getByText("付箋2件")).toBeInTheDocument();

    await userEvent.setup().click(within(card).getByRole("button", { name: "役に立った" }));
    await waitFor(() => expect(calls.some((c) => c.key === "PUT /reviews/88/helpful")).toBe(true));
  });

  it("メンバーでなければ、レビューを取りに行かない", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
    });
    renderAt("/projects/ofukuro/dashboard");
    expect(
      await screen.findByText("このページは作品のメンバーだけが見られます。"),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.key.includes("/reviews"))).toBe(false);
  });
});
