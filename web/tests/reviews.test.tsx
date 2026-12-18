import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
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

const community = [
  {
    id: "1",
    reviewer: { id: null, display_name: "匿名" },
    mine: false,
    submitted_at: "2026-12-12T03:00:00.000Z",
    device_type: "pc",
    one_fix: null,
    stuck_point: null,
    good_point: null,
    free_text: null,
    pins: [{ ...pin, screenshot_url: "/api/reviews/1/pins/7/screenshot" }],
  },
];

describe("S-02 からレビューを始める", () => {
  it("ログインしていなくても、作者が読めるレビューは中身を出し、まだ読めないものは数だけを出す", async () => {
    mockFetch({
      "GET /auth/me": () => ({
        status: 401,
        body: { error: { code: "unauthorized", message: "" } },
      }),
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: { data: community, meta: { count: 3, locked_count: 2 } },
      }),
    });
    renderAt("/projects/ofukuro");
    const list = await screen.findByRole("list", { name: "みんなのレビュー" });
    expect(list).toHaveTextContent("登録ボタンの反応がない");
    expect(screen.getByRole("heading", { name: /みんなのレビュー\s*3件/ })).toBeInTheDocument();
    expect(
      screen.getByText("ほかに2件届いています。作者が読めるようになると、ここにも出ます"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/ログインすると|承認されたOB・OG/)).toBeNull();
  });

  it("作者以外には、みんなのレビューをコメント欄のように出す。匿名は名前を出さない", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: true } },
      }),
      "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data: community } }),
    });
    renderAt("/projects/ofukuro");
    const list = await screen.findByRole("list", { name: "みんなのレビュー" });
    expect(list).toHaveTextContent("匿名");
    expect(list).toHaveTextContent("登録ボタンの反応がない");
    expect(within(list).getByRole("img", { name: "付箋1を貼った画面" })).toHaveAttribute(
      "src",
      "/api/reviews/1/pins/7/screenshot",
    );
  });

  it("作者がまだ1件も読めないときは、中身を出さず数だけを出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: true } },
      }),
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: { data: [], meta: { count: 1, locked_count: 1 } },
      }),
    });
    renderAt("/projects/ofukuro");
    expect(
      await screen.findByText("1件届いています。作者が読めるようになると、ここにも出ます"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "みんなのレビュー" })).not.toBeInTheDocument();
    expect(screen.queryByText("まだありません。最初の1件を書いてみませんか。")).toBeNull();
  });

  it("レビューするを押すと、間の画面なしで作品の上に付箋を貼る画面へ進む", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: true } },
      }),
      "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data: [] } }),
      "POST /projects/ofukuro/reviews": () => ({
        status: 201,
        body: { data: { ...draft, pins: [] } },
      }),
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins: [] } } }),
    });
    const router = renderAt("/projects/ofukuro");
    await userEvent.setup().click(await screen.findByRole("button", { name: "レビューする" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/try"));
    expect(await screen.findByTitle("おふくろの味の画面")).toBeInTheDocument();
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
    expect(
      await screen.findByRole("link", { name: "届いたレビューはダッシュボードで読めます" }),
    ).toHaveAttribute("href", "/projects/ofukuro/dashboard");
    expect(screen.queryByRole("button", { name: "レビューする" })).toBeNull();
    // ownerには、作品を編集するの下にチームに招待するボタンを出す
    expect(screen.getByRole("link", { name: "チームに招待する" })).toHaveAttribute(
      "href",
      "/projects/ofukuro/invite?from=project",
    );
  });

  it("owner以外のメンバーには、チームに招待するボタンを出さない", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, my_role: "member" } },
      }),
    });
    renderAt("/projects/ofukuro");
    expect(await screen.findByRole("link", { name: "作品を編集する" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "チームに招待する" })).toBeNull();
  });
});

describe("S-09 付箋を見直して送る", () => {
  it("文章の欄はなく、付箋がなければ送れない。上に作品名を出し、作品名から作品のサイトが開く", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins: [] } } }),
    });
    renderAt("/reviews/120/edit");
    expect(await screen.findByRole("heading", { name: "おふくろの味" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByText("まだ付箋がありません")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "付箋0枚を送る" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "付箋を足す" })).toHaveAttribute(
      "href",
      "/projects/ofukuro/try",
    );
    expect(await screen.findByRole("link", { name: /おふくろの味/ })).toHaveAttribute(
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

  it("送る前なら、付箋の文を直したり、はがしたりできる", async () => {
    let pins = [pin];
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins } } }),
      [`PATCH /reviews/120/pins/${pin.id}`]: (init) => {
        pins = [{ ...pin, comment: String(body(init).comment) }];
        return { status: 204 };
      },
      [`DELETE /reviews/120/pins/${pin.id}`]: () => {
        pins = [];
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    renderAt("/reviews/120/edit");
    await user.click(await screen.findByRole("button", { name: "付箋1の文を直す" }));
    const text = screen.getByRole("textbox", { name: "付箋1の文" });
    expect(text).toHaveValue("登録ボタンの反応がない");
    await user.clear(text);
    await user.type(text, "登録ボタンが押せない");
    await user.click(screen.getByRole("button", { name: "直す" }));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "貼った付箋（1枚）" })).toHaveTextContent(
        "登録ボタンが押せない",
      ),
    );
    const sent = calls.find((c) => c.key === `PATCH /reviews/120/pins/${pin.id}`);
    expect(body(sent?.init)).toEqual({ comment: "登録ボタンが押せない" });

    await user.click(screen.getByRole("button", { name: "付箋1をはがす" }));
    expect(await screen.findByText("まだ付箋がありません")).toBeInTheDocument();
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

  it("紙飛行機で送ると、作品のページでお礼とみんなのレビューを出す", async () => {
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
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: true } },
      }),
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: { data: [{ ...community[0], mine: true }] },
      }),
    });
    const router = renderAt("/reviews/120/edit");
    await userEvent.setup().click(await screen.findByRole("button", { name: "付箋1枚を送る" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro"));
    expect(await screen.findByRole("status")).toHaveTextContent("ありがとうございます");
    expect(await screen.findByRole("list", { name: "みんなのレビュー" })).toHaveTextContent(
      "あなた",
    );
  });

  it("サーバーが断った理由を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: { ...draft, pins: [pin] } } }),
      "POST /reviews/120/submit": () => ({
        status: 429,
        body: { error: { code: "rate_limited", message: "レビューの提出は1日10件までです" } },
      }),
    });
    renderAt("/reviews/120/edit");
    await userEvent.setup().click(await screen.findByRole("button", { name: "付箋1枚を送る" }));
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
      size: "medium",
      pin_count: 2,
    },
  ];

  const reviewsResponse = () => ({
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
  });

  it("届いた声を画面ごとの付箋で出し、読めない声はモザイクにする", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, my_role: "owner" } },
      }),
      "GET /projects/ofukuro/reviews": reviewsResponse,
    });
    renderAt("/projects/ofukuro/dashboard");
    const todo = (await screen.findByRole("heading", { name: /まだ直していない/ })).closest(
      "section",
    )!;
    // 読める付箋1枚と、読めないレビューの付箋2枚
    expect(within(todo).getByText("3枚")).toBeInTheDocument();
    expect(
      within(todo).getByRole("button", {
        name: "/register：ここを押しても反応がない（1枚）を開く",
      }),
    ).toBeInTheDocument();
    // 読めない声の文は出さない
    expect(screen.queryByText(/トップの説明文が/)).not.toBeInTheDocument();
    expect(within(todo).getByText(/まだ読めない声/)).toBeInTheDocument();
    expect(within(todo).getByText(/もう1件読めます/)).toBeInTheDocument();
    // 今の画面のまま、おまかせで作品を選ぶ半分の画面を開く
    expect(within(todo).getByRole("link", { name: "レビューを書く" }).getAttribute("href")).toMatch(
      /pick=1$/,
    );
    const done = screen.getByRole("heading", { name: /直した/ }).closest("section")!;
    expect(within(done).getByText("0枚")).toBeInTheDocument();
  });

  it("付箋を開いて直したの印を付け、全文では役に立ったを付けられる", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, my_role: "owner" } },
      }),
      "GET /projects/ofukuro/reviews": reviewsResponse,
      "PUT /pins/301/fixed": () => ({ status: 200, body: { data: { id: "301", fixed: true } } }),
      "PUT /reviews/88/helpful": () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard");
    await user.click(await screen.findByRole("button", { name: /^\/register：.*を開く$/ }));

    const open = screen.getByRole("region", { name: "ここを押しても反応がない" });
    expect(within(open).getByText(/匿名・.*・スマートフォン/)).toBeInTheDocument();
    await user.click(
      within(open).getByRole("checkbox", { name: "直した：ここを押しても反応がない" }),
    );
    await waitFor(() => expect(calls.some((c) => c.key === "PUT /pins/301/fixed")).toBe(true));

    await user.click(within(open).getByRole("button", { name: "レビューの全文を読む" }));
    const card = screen.getByText("登録のあと何も表示されない").closest("article")!;
    expect(card).toBeVisible();
    expect(within(card).getByText(/\/ → \/register（5分12秒）/)).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "役に立った" }));
    await waitFor(() => expect(calls.some((c) => c.key === "PUT /reviews/88/helpful")).toBe(true));

    await user.click(within(open).getByRole("button", { name: "付箋を閉じる" }));
    expect(
      screen.queryByRole("region", { name: "ここを押しても反応がない" }),
    ).not.toBeInTheDocument();
  });

  it("同じ画面でも、緑の束を開くと直した声だけを緑のまま開く", async () => {
    const [first] = reviews;
    if (first.locked) throw new Error("読めるレビューを用意してください");
    const pin = first.pins[0];
    const both: ProjectReview[] = [
      {
        ...first,
        pins: [
          { ...pin, fixed: true },
          { ...pin, id: "302", comment: "入力欄が小さい", fixed: false },
        ],
      },
    ];
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, my_role: "owner" } },
      }),
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: { data: both, meta: { unlock: { mode: "all_after_one", locked_count: 0 } } },
      }),
    });
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard");
    const done = (await screen.findByRole("heading", { name: /^直した/ })).closest("section")!;
    await user.click(within(done).getByRole("button", { name: /^\/register：.*を開く$/ }));

    const open = screen.getByRole("region", { name: "ここを押しても反応がない" });
    expect(within(open).getAllByRole("checkbox")).toHaveLength(1);
    expect(within(open).getByRole("checkbox")).toBeChecked();
    expect(open.querySelector(".paper")).toHaveClass("paper-green");
    // 黄色の束は、開いていないので板に残る
    const todo = screen.getByRole("heading", { name: /まだ直していない/ }).closest("section")!;
    expect(
      within(todo).getByRole("button", { name: "/register：入力欄が小さい（1枚）を開く" }),
    ).toBeInTheDocument();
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
