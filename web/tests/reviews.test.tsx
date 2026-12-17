import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { MyReview, ProjectDetail, ProjectReview, WriterPin } from "../src/api/types";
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

const pin: WriterPin = {
  id: "7",
  page_path: "/",
  comment: "登録ボタンの反応がない",
  screenshot_url: null,
};

describe("S-02 からレビューを始める", () => {
  it("作者でなければ、使ってレビューする入口だけを出す。フォームの入口はない", async () => {
    mockFetch({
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
    });
    renderAt("/projects/ofukuro");
    // 作者以外には、良かったところの冒頭だけを見せる（空のものは出さない）
    const teasers = await screen.findByRole("list", { name: "良かったところ（冒頭）" });
    expect(within(teasers).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "使ってレビューする" })).toHaveAttribute(
      "href",
      "/projects/ofukuro/try",
    );
    expect(screen.queryByRole("link", { name: "フォームでレビューする" })).toBeNull();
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
    expect(screen.queryByRole("link", { name: "使ってレビューする" })).toBeNull();
  });
});

describe("S-09 付箋を見直して送る", () => {
  it("文章の欄はなく、付箋がなければ送れない。付箋を足す入口とサイトを開く入口を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins: [] } } }),
    });
    renderAt("/reviews/120/edit");
    expect(await screen.findByRole("heading", { name: "付箋を見直して送る" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("まだ付箋がありません")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "付箋を送る" })).toBeDisabled();
    expect(screen.getByRole("link", { name: /付箋を足す/ })).toHaveAttribute(
      "href",
      "/projects/ofukuro/try",
    );
    expect(screen.getByRole("link", { name: /作品のサイトを開く/ })).toHaveAttribute(
      "href",
      project.deploy_url,
    );
  });

  it("作品の情報が返ってこなくても、付箋を見直せる", async () => {
    const { project: _omit, ...bare } = draft;
    void _omit;
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...bare, pins: [pin] } } }),
    });
    renderAt("/reviews/120/edit");
    expect(await screen.findByRole("region", { name: "貼った付箋（1枚）" })).toHaveTextContent(
      "登録ボタンの反応がない",
    );
  });

  it("匿名にするかは選んだらすぐ保存する", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins: [pin] } } }),
      "PATCH /reviews/120": (init) => ({
        status: 200,
        body: { data: { ...draft, pins: [pin], ...body(init) } },
      }),
    });
    renderAt("/reviews/120/edit");
    await userEvent.setup().click(await screen.findByLabelText(/匿名で出す/));
    await waitFor(() => expect(calls.some((c) => c.key === "PATCH /reviews/120")).toBe(true));
    const save = calls.find((c) => c.key === "PATCH /reviews/120");
    expect(body(save?.init)).toEqual({ is_anonymous: true });
  });

  it("確認してから送り、お礼とレビューを待っている作品を出す", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins: [pin] } } }),
      "POST /reviews/120/submit": () => ({
        status: 200,
        body: {
          data: {
            ...draft,
            pins: [pin],
            status: "submitted",
            editable_until: "2026-12-17T00:00:00Z",
          },
        },
      }),
      "GET /recommendations/review-targets": () => ({
        status: 200,
        body: { data: [project, { ...project, slug: "kakeibo", title: "かけいぼ" }] },
      }),
    });
    renderAt("/reviews/120/edit");
    await userEvent.setup().click(await screen.findByRole("button", { name: "付箋を送る" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("付箋1枚を送ります"));
    expect(
      await screen.findByRole("heading", { name: "ありがとうございます" }),
    ).toBeInTheDocument();
    // 送った作品自体はすすめない
    expect(await screen.findByRole("link", { name: "かけいぼ" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "おふくろの味" })).toBeNull();
  });

  it("サーバーが断った理由を出す", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins: [pin] } } }),
      "POST /reviews/120/submit": () => ({
        status: 429,
        body: { error: { code: "rate_limited", message: "レビューの提出は1日10件までです" } },
      }),
    });
    renderAt("/reviews/120/edit");
    await userEvent.setup().click(await screen.findByRole("button", { name: "付箋を送る" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("1日10件まで");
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
