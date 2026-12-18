import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyReview, WriterPin } from "../src/api/types";
import { canTry } from "../src/features/overlay/frame";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const pin: WriterPin = {
  id: "7",
  page_path: "/",
  comment: "文字が小さい",
  screenshot_url: null,
  page_x: 100,
  page_y: 50,
  viewport_w: 400,
  viewport_h: 225,
};
const draft = (pins: WriterPin[]): MyReview => ({
  id: "120",
  project_id: "12",
  project: {
    slug: "ofukuro",
    title: "おふくろの味",
    deploy_url: "http://ofukuro.example.app",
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
  pins,
});

const detail = {
  id: "12",
  slug: "ofukuro",
  title: "おふくろの味",
  summary: "家庭の味",
  deploy_url: "http://ofukuro.example.app",
  thumbnail_url: null,
  tags: [],
  origin: { type: "hackathon", label: null },
  review_count: 0,
  last_activity_at: null,
  widget_connected: false,
  members: [],
  description: null,
  repo_url: null,
  visibility: "public",
  my_role: null,
};

/** 小窓の代わり。中身は別の document に出る */
function fakeMiniWindow() {
  // 名前の計算に window が要るので、iframe の document を使う
  const frame = document.createElement("iframe");
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  const view = frame.contentWindow as unknown as typeof window;
  vi.spyOn(view.HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, 0, 400, 225),
  );
  vi.spyOn(view.HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const pip = {
    document: doc,
    // 共有を選ぶ画面は、小窓から出す
    get navigator() {
      return navigator;
    },
    open: vi.fn((): Window | null => null),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    close: vi.fn(),
  };
  vi.stubGlobal("documentPictureInPicture", { requestWindow: vi.fn(async () => pip) });
  return pip;
}

/** 共有で選ばれたもの（タブなら browser） */
function fakeShare(surface: string) {
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn(),
    getSettings: () => ({ displaySurface: surface }),
  };
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const getDisplayMedia = vi.fn(async () => stream);
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getDisplayMedia },
    configurable: true,
  });
  return { track, getDisplayMedia };
}

beforeEach(() => {
  // jsdom は canvas を描けないので、写真なしで付箋を残す道を通す
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(window, "open").mockReturnValue(null);
  vi.spyOn(window, "focus").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, "mediaDevices");
});

describe("S-19 小窓の形（小窓が使えるパソコンのブラウザ）", () => {
  it("作品のタブを共有し、映った画面を押した場所に付箋を貼る。仕上げると付箋を見直す画面へ進む", async () => {
    const pip = fakeMiniWindow();
    const { getDisplayMedia } = fakeShare("browser");
    let pins: WriterPin[] = [];
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft(pins) } }),
      "POST /reviews/120/pins": () => {
        pins = [pin];
        return { status: 201, body: { data: { id: "7" } } };
      },
    });
    const router = renderAt("/projects/ofukuro/try");
    expect(screen.queryByTitle("おふくろの味の画面")).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "小窓を開く" }));
    // 小窓を開いたら、プラットフォームのタブには何も足さない
    await waitFor(() => expect(pip.document.body.childElementCount).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "小窓を開く" })).toBeNull();

    const mini = within(pip.document.body);
    expect(mini.getByText("おふくろの味")).toBeInTheDocument();
    const work = { close: vi.fn() };
    vi.mocked(pip.open).mockReturnValue(work as unknown as Window);
    // 1回押すだけで、作品を開いて共有を選ぶ画面まで出す
    fireEvent.click(mini.getByRole("button", { name: "作品を開く" }));
    expect(pip.open).toHaveBeenCalledWith("http://ofukuro.example.app", "_blank");
    const screenArea = await mini.findByRole("group", { name: /作品の画面/ });
    expect(getDisplayMedia).toHaveBeenCalledWith(
      expect.objectContaining({ selfBrowserSurface: "exclude", audio: false }),
    );

    // 付箋に書いてから、つまんで作品の画面に落とすと、その場所に貼れる
    // 小窓の窓で動きを追う。jsdomにはPointerEventがないので、座標を持てるMouseEventで代える
    const view = pip.document.defaultView as unknown as typeof window;
    Object.assign(view, { PointerEvent: view.MouseEvent });
    expect(screenArea).toBeInTheDocument();
    fireEvent.click(mini.getByRole("button", { name: "付箋を書く" }));
    const note = await mini.findByLabelText(/気になったこと/);
    fireEvent.change(note, { target: { value: "文字が小さい" } });
    fireEvent.pointerDown(note, { clientX: 200, clientY: 400 });
    fireEvent.pointerMove(view, { clientX: 100, clientY: 50 });
    fireEvent.pointerUp(view, { clientX: 100, clientY: 50 });
    expect(await mini.findByRole("button", { name: "付箋を書く" })).toBeInTheDocument();
    expect(mini.queryByLabelText(/気になったこと/)).toBeNull();
    await waitFor(() => expect(calls.some((c) => c.key === "POST /reviews/120/pins")).toBe(true));
    // 貼った付箋は、右下の山に積む
    expect(await mini.findByRole("button", { name: "付箋1枚を見直して送る" })).toHaveTextContent(
      "文字が小さい",
    );
    const sent = calls.find((c) => c.key === "POST /reviews/120/pins");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      comment: "文字が小さい",
      page_xy: [100, 50],
      viewport: [400, 225],
    });

    fireEvent.click(mini.getByRole("button", { name: "付箋1枚を見直して送る" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/reviews/120/edit"));
    expect(pip.close).toHaveBeenCalled();
    // 送る画面に戻るときは、作品のタブも閉じる
    expect(work.close).toHaveBeenCalledTimes(1);
  });

  it("映った画面を押すと、その場所に刺した付箋を型で書ける。点線の型からは作品全体への付箋も書ける", async () => {
    const pip = fakeMiniWindow();
    fakeShare("browser");
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
      "POST /reviews/120/pins": () => ({ status: 201, body: { data: { id: "7" } } }),
    });
    renderAt("/projects/ofukuro/try");
    await userEvent.click(await screen.findByRole("button", { name: "小窓を開く" }));
    const mini = within(pip.document.body);
    fireEvent.click(mini.getByRole("button", { name: "作品を開く" }));
    const screenArea = await mini.findByRole("group", { name: /作品の画面/ });
    expect(mini.getByRole("button", { name: /作品全体について書く/ })).toBeInTheDocument();

    fireEvent.click(screenArea, { clientX: 200, clientY: 100 });
    const form = await mini.findByRole("form", { name: "付箋1" });
    expect(form).toHaveTextContent("押した場所への付箋");
    // 刺したら画面を止める（映っている画面は下げる）
    expect(mini.queryByRole("group", { name: /作品の画面/ })).toBeNull();
    fireEvent.change(mini.getByLabelText(/気になったこと/), {
      target: { value: "ここが押せない" },
    });
    fireEvent.click(mini.getByRole("button", { name: "貼る" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /reviews/120/pins")).toBe(true));
    const sent = calls.find((c) => c.key === "POST /reviews/120/pins");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      comment: "ここが押せない",
      page_xy: [200, 100],
      viewport: [400, 225],
    });

    // 型を押すと、作品全体への付箋
    fireEvent.click(await mini.findByRole("button", { name: /作品全体について書く/ }));
    expect(await mini.findByRole("form", { name: "付箋1" })).toHaveTextContent("作品全体への付箋");
    // ×で取り消すと、型に戻る
    fireEvent.click(mini.getByRole("button", { name: "取り消す" }));
    expect(await mini.findByRole("button", { name: /作品全体について書く/ })).toBeInTheDocument();
  });

  it("タブ以外を共有したら、すぐ止めて選び直してもらう", async () => {
    const pip = fakeMiniWindow();
    const { track } = fakeShare("monitor");
    mockFetch({
      "GET /auth/me": loggedIn,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
    });
    renderAt("/projects/ofukuro/try");
    await userEvent.click(await screen.findByRole("button", { name: "小窓を開く" }));
    const mini = within(pip.document.body);
    fireEvent.click(mini.getByRole("button", { name: "作品を開く" }));
    expect(await mini.findByText(/作品のタブを選んでください/)).toBeInTheDocument();
    // 選び直しは、道具のカメラから
    expect(mini.getByRole("button", { name: "作品のタブを共有する" })).toBeInTheDocument();
    expect(track.stop).toHaveBeenCalled();
    expect(mini.queryByRole("button", { name: /作品の画面/ })).not.toBeInTheDocument();
  });

  it("小窓の後ろのタブに、この作品に前に送った自分のレビューも出す", async () => {
    fakeMiniWindow();
    const mine = {
      id: "99",
      reviewer: { id: "5", display_name: "わたし" },
      mine: true,
      submitted_at: "2026-12-17T10:00:00+09:00",
      device_type: "pc",
      one_fix: null,
      stuck_point: null,
      good_point: null,
      free_text: null,
      pins: [{ ...pin, id: "50", comment: "前に送った付箋" }],
    };
    const other = {
      ...mine,
      id: "98",
      mine: false,
      reviewer: { id: "8", display_name: "ほかの人" },
    };
    mockFetch({
      "GET /auth/me": loggedIn,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
      "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data: [mine, other] } }),
    });
    renderAt("/projects/ofukuro/try");
    const list = await screen.findByRole("list", { name: "これまでに送ったレビュー" });
    expect(list).toHaveTextContent("前に送った付箋");
    expect(list).not.toHaveTextContent("ほかの人");
    expect(
      screen.getByRole("heading", { name: "これまでに送ったレビュー 1件" }),
    ).toBeInTheDocument();
  });

  it("タブを共有しなくても、場所なしの付箋を書ける", async () => {
    const pip = fakeMiniWindow();
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
      "POST /reviews/120/pins": () => ({ status: 201, body: { data: { id: "7" } } }),
    });
    renderAt("/projects/ofukuro/try");
    await userEvent.click(await screen.findByRole("button", { name: "小窓を開く" }));
    const mini = within(pip.document.body);
    // 束を押すと、作品全体への付箋になる
    fireEvent.click(mini.getByRole("button", { name: "付箋を書く" }));
    const form = await mini.findByRole("form", { name: "付箋1" });
    expect(form).toHaveTextContent("作品全体への付箋");
    fireEvent.change(mini.getByLabelText(/気になったこと/), {
      target: { value: "読み込みが遅い" },
    });
    fireEvent.click(mini.getByRole("button", { name: "貼る" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /reviews/120/pins")).toBe(true));
    // ✓で貼ったら、書く付箋は閉じて＋に戻る
    expect(await mini.findByRole("button", { name: "付箋を書く" })).toBeInTheDocument();
    expect(mini.queryByLabelText(/気になったこと/)).toBeNull();
    const sent = calls.find((c) => c.key === "POST /reviews/120/pins");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      comment: "読み込みが遅い",
      page_xy: [0, 0],
      viewport: [0, 0],
    });
  });

  it("レビューするを押すと小窓を開き、ポップアップを許可していれば作品のタブも開いて、すぐ共有を聞く", async () => {
    const pip = fakeMiniWindow();
    const { getDisplayMedia } = fakeShare("browser");
    const work = { opener: window, close: vi.fn() };
    vi.mocked(window.open).mockReturnValue(work as unknown as Window);
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: detail } }),
      "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data: [] } }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
    });
    const router = renderAt("/projects/ofukuro");
    await userEvent.click(await screen.findByRole("button", { name: "レビューする" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/try"));
    expect(window.open).toHaveBeenCalledWith("http://ofukuro.example.app", "_blank");
    const mini = within(pip.document.body);
    expect(await mini.findByRole("group", { name: /作品の画面/ })).toBeInTheDocument();
    expect(getDisplayMedia).toHaveBeenCalledTimes(1);
    // 作品を開くのは「作品を開く」だけ。上の作品名はリンクにしない
    expect(mini.queryByRole("link", { name: /おふくろの味/ })).not.toBeInTheDocument();

    // patch noteに戻ると、開いた作品のタブを閉じ、また作品を開けるようにする
    await userEvent.click(mini.getByRole("button", { name: "patch noteに戻る" }));
    expect(work.close).toHaveBeenCalledTimes(1);
    expect(await mini.findByRole("button", { name: "作品を開く" })).toBeInTheDocument();
  });

  it("ポップアップが止められたら、小窓の作品を開くで開いてもらい、許可のしかたを出す", async () => {
    const pip = fakeMiniWindow();
    fakeShare("browser");
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: detail } }),
      "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data: [] } }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
    });
    renderAt("/projects/ofukuro");
    await userEvent.click(await screen.findByRole("button", { name: "レビューする" }));
    const mini = within(pip.document.body);
    expect(await mini.findByRole("button", { name: "作品を開く" })).toBeInTheDocument();
    expect(mini.getByText(/ポップアップを常に許可すると/)).toBeInTheDocument();
  });

  it("httpとhttpsの作品なら、どのブラウザでも使ってレビューできる", () => {
    expect(canTry("http://ofukuro.example.app")).toBe(true);
    expect(canTry("https://ofukuro.example.app")).toBe(true);
    expect(canTry("ftp://ofukuro.example.app")).toBe(false);
  });
});
