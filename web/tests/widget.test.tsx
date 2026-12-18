import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProjectDetail, WidgetSettings } from "../src/api/types";
import { normalizeOrigin } from "../src/pages/widget-settings/WidgetSettingsPage";
import { guestMe, mockFetch, renderAt, sampleUser } from "./helpers";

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
  review_count: 0,
  last_activity_at: null,
  widget_connected: true,
  members: [{ id: "9", display_name: "けん" }],
  description: null,
  repo_url: null,
  visibility: "public",
  my_role: null,
};

const settings: WidgetSettings = {
  widget_key: "k1",
  embed_code: '<script async src="https://fbp.example/widget.js" data-fbp-key="k1"></script>',
  connected: false,
  connected_at: null,
  last_received_at: null,
  origins: ["https://ofukuro.example.app"],
  tracking_enabled: true,
};

const member = { ...project, my_role: "owner" as const };

afterEach(() => vi.restoreAllMocks());

describe("許可するオリジンの形", () => {
  it("https とホストだけ、http は localhost だけを受け付ける", () => {
    expect(normalizeOrigin("https://ofukuro.example.app/")).toBe("https://ofukuro.example.app");
    expect(normalizeOrigin("http://localhost:5173")).toBe("http://localhost:5173");
    expect(normalizeOrigin("https://a.example:443")).toBe("https://a.example");
    expect(normalizeOrigin("http://ofukuro.example.app")).toBeNull();
    expect(normalizeOrigin("https://a.example/app")).toBeNull();
    expect(normalizeOrigin("https://a.example/?x=1")).toBeNull();
    expect(normalizeOrigin("ofukuro.example.app")).toBeNull();
  });
});

describe("S-07 ウィジェットの設定", () => {
  it("埋め込みコードと、まだつながっていないことを出す。オリジンを足すと一覧ごと送る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: member } }),
      "GET /projects/ofukuro/widget": () => ({ status: 200, body: { data: settings } }),
      "PUT /projects/ofukuro/origins": (init) => ({
        status: 200,
        body: { data: { ...settings, origins: JSON.parse(String(init?.body)).origins } },
      }),
    });
    renderAt("/projects/ofukuro/widget");
    expect(await screen.findByText(/まだ通信がありません/)).toBeInTheDocument();
    expect(screen.getByLabelText("作品のHTMLに貼ってください")).toHaveValue(settings.embed_code);
    // 1つしかないオリジンは外せない
    expect(
      screen.getByRole("button", { name: "https://ofukuro.example.appを外す" }),
    ).toBeDisabled();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText("足すオリジン"), "http://example.com");
    await user.click(screen.getByRole("button", { name: "足す" }));
    expect(screen.getByLabelText("足すオリジン")).toHaveAccessibleDescription(
      /http:\/\/ は localhost だけ/,
    );
    expect(calls.some((c) => c.key === "PUT /projects/ofukuro/origins")).toBe(false);

    await user.clear(screen.getByLabelText("足すオリジン"));
    await user.type(screen.getByLabelText("足すオリジン"), "http://localhost:5173/");
    await user.click(screen.getByRole("button", { name: "足す" }));
    expect(await screen.findByText("http://localhost:5173")).toBeInTheDocument();
    const sent = JSON.parse(
      String(calls.find((c) => c.key === "PUT /projects/ofukuro/origins")?.init?.body),
    );
    expect(sent.origins).toEqual(["https://ofukuro.example.app", "http://localhost:5173"]);
  });

  it("行動ログのスイッチを切ると false を送る。鍵の作り直しは確かめてから送る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: member } }),
      "GET /projects/ofukuro/widget": () => ({
        status: 200,
        body: {
          data: { ...settings, connected: true, last_received_at: new Date().toISOString() },
        },
      }),
      "PATCH /projects/ofukuro/widget": () => ({
        status: 200,
        body: { data: { ...settings, connected: true, tracking_enabled: false } },
      }),
      "POST /projects/ofukuro/widget-key": () => ({
        status: 200,
        body: {
          data: {
            ...settings,
            widget_key: "k2",
            embed_code: settings.embed_code.replace("k1", "k2"),
          },
        },
      }),
    });
    renderAt("/projects/ofukuro/widget");
    expect(await screen.findByText(/接続済み（最終受信：/)).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("switch", { name: "どの画面を見たかを記録する" }));
    await waitFor(() => expect(screen.getByRole("switch")).not.toBeChecked());
    const patch = calls.find((c) => c.key === "PATCH /projects/ofukuro/widget");
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ tracking_enabled: false });

    const confirm = vi
      .spyOn(window, "confirm")
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true);
    await user.click(screen.getByRole("button", { name: "鍵を作り直す" }));
    expect(calls.some((c) => c.key === "POST /projects/ofukuro/widget-key")).toBe(false);
    await user.click(screen.getByRole("button", { name: "鍵を作り直す" }));
    expect(await screen.findByText(/新しい鍵にしました/)).toBeInTheDocument();
    expect(screen.getByLabelText("作品のHTMLに貼ってください")).toHaveValue(
      settings.embed_code.replace("k1", "k2"),
    );
    expect(confirm).toHaveBeenCalledTimes(2);
  });

  it("メンバーでなければ設定を読まない", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
    });
    renderAt("/projects/ofukuro/widget");
    expect(
      await screen.findByText("このページは作品のメンバーだけが見られます。"),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.key === "GET /projects/ofukuro/widget")).toBe(false);
  });
});

describe("使ってレビューする", () => {
  const detailHandlers = {
    "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
    "GET /projects/ofukuro/reviews": () => ({
      status: 200,
      body: { data: [], meta: { count: 0 } },
    }),
  };

  it("先に空のタブを開き、もらったURLへ移す。仕上げのリンクも出す", async () => {
    const tab = { opener: {} as unknown, location: { href: "" }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    mockFetch({
      "GET /auth/me": loggedIn,
      ...detailHandlers,
      "POST /projects/ofukuro/review-sessions": () => ({
        status: 201,
        body: {
          data: {
            review_id: "120",
            open_url: "https://ofukuro.example.app/?fbp_t=abc",
            expires_at: "2026-12-17T12:00:00Z",
          },
        },
      }),
    });
    renderAt("/projects/ofukuro");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "使ってレビューする" }));
    await waitFor(() => expect(tab.location.href).toBe("https://ofukuro.example.app/?fbp_t=abc"));
    expect(open).toHaveBeenCalledWith("", "_blank");
    expect(tab.opener).toBeNull();
    expect(screen.getByRole("link", { name: "このタブでレビューを仕上げる" })).toHaveAttribute(
      "href",
      "/reviews/120/edit",
    );
  });

  it("タブが止められたら、作品を開くリンクを出す", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    mockFetch({
      "GET /auth/me": loggedIn,
      ...detailHandlers,
      "POST /projects/ofukuro/review-sessions": () => ({
        status: 201,
        body: {
          data: {
            review_id: "120",
            open_url: "https://ofukuro.example.app/?fbp_t=abc",
            expires_at: "",
          },
        },
      }),
    });
    renderAt("/projects/ofukuro");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "使ってレビューする" }));
    expect(await screen.findByRole("link", { name: "作品を開く" })).toHaveAttribute(
      "href",
      "https://ofukuro.example.app/?fbp_t=abc",
    );
    // 開けていないので、「開きました」とは言わない
    expect(screen.queryByText(/作品を新しいタブで開きました/)).toBeNull();
  });

  it("失敗したら空のタブを閉じて、理由を出す", async () => {
    const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
    vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
    mockFetch({
      "GET /auth/me": loggedIn,
      ...detailHandlers,
      "POST /projects/ofukuro/review-sessions": () => ({
        status: 403,
        body: {
          error: { code: "forbidden", message: "自分の作品にはレビューできません", fields: {} },
        },
      }),
    });
    renderAt("/projects/ofukuro");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "使ってレビューする" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("自分の作品にはレビューできません");
    expect(tab.close).toHaveBeenCalled();
  });

  it("ログインしていなければ、ログインへ送ってタブは開かない", async () => {
    const open = vi.spyOn(window, "open");
    mockFetch({ "GET /auth/me": guestMe, ...detailHandlers });
    const router = renderAt("/projects/ofukuro");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "使ってレビューする" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(open).not.toHaveBeenCalled();
  });

  it("ウィジェットがつながっていない作品には出さない", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      ...detailHandlers,
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...project, widget_connected: false } },
      }),
    });
    renderAt("/projects/ofukuro");
    // ウィジェットのない作品は、押すとその場で付箋を貼る画面へ進むボタンになる
    expect(await screen.findByRole("button", { name: "レビューする" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "使ってレビューする" })).toBeNull();
  });
});

describe("S-09 作品の上で貼った付箋", () => {
  it("レビューを仕上げる画面に、貼った付箋を番号つきで出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({
        status: 200,
        body: {
          data: {
            id: "120",
            project_id: "12",
            status: "draft",
            one_fix: "",
            stuck_point: "",
            good_point: "",
            free_text: "",
            is_anonymous: false,
            submitted_at: null,
            editable_until: null,
            pins: [
              {
                id: "1",
                page_path: "/",
                comment: "いいねを押しても変わらない",
                screenshot_url: "/api/files/pins/1.jpg",
              },
              { id: "2", page_path: "/recipes", comment: "戻るボタンがない", screenshot_url: null },
            ],
          },
        },
      }),
    });
    renderAt("/reviews/120/edit");
    const list = await screen.findByRole("region", { name: "貼った付箋（2枚）" });
    // トップの画面（/）は、出しても伝わらないので出さない
    expect(list).toHaveTextContent("1いいねを押しても変わらない");
    expect(list).not.toHaveTextContent("変わらない/");
    expect(list).toHaveTextContent("2戻るボタンがない/recipes");
    expect(screen.getByRole("img", { name: "付箋1を貼った画面" })).toHaveAttribute(
      "src",
      "/api/files/pins/1.jpg",
    );
  });
});

describe("S-15 ウィジェットの入れ方", () => {
  it("ログインしなくても読め、Next.jsの例と記録しないものを出す", async () => {
    mockFetch({ "GET /auth/me": guestMe });
    renderAt("/guide/widget");
    expect(
      await screen.findByRole("heading", { name: "ウィジェットの入れ方" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/strategy="afterInteractive"/)).toBeInTheDocument();
    expect(screen.getByText(/入力欄の中身、キー入力、パスワードの欄/)).toBeInTheDocument();
  });
});
