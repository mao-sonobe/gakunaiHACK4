import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MyReview, WriterPin } from "../src/api/types";
import { fitWidth } from "../src/features/overlay/shotFile";
import { mockFetch, renderAt, sampleUser } from "./helpers";

// jsdom には canvas がないので、写真を縮める処理だけ差し替える
vi.mock("../src/features/overlay/shotFile", async (orig) => {
  const real = await orig<typeof import("../src/features/overlay/shotFile")>();
  return {
    ...real,
    prepareShot: vi.fn(async () => ({
      blob: new Blob(["jpeg"], { type: "image/jpeg" }),
      width: 800,
      height: 1600,
      url: "blob:shot",
    })),
  };
});

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const draft = (pins: WriterPin[], deployUrl = "https://ofukuro.example.app"): MyReview => ({
  id: "120",
  project_id: "12",
  project: { slug: "ofukuro", title: "おふくろの味", deploy_url: deployUrl, thumbnail_url: null },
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

/** スマートフォンの幅（390px）にする */
function phoneWidth() {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({
      matches: q.includes("max-width: 767px"),
      media: q,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("S-19 スマートフォンの枠の形", () => {
  beforeEach(() => {
    phoneWidth();
    // jsdom には PointerEvent と URL.revokeObjectURL がない
    class FakePointerEvent extends MouseEvent {
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerId = init.pointerId ?? 0;
      }
    }
    vi.stubGlobal("PointerEvent", FakePointerEvent);
    URL.revokeObjectURL = vi.fn();
    localStorage.clear();
  });
  afterEach(() => vi.restoreAllMocks());

  it("作品を画面いっぱいに出し、ボタンを押したときだけ付箋モードにする。貼ったら元に戻り、枠は作り直さない", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 390, 844),
    );
    let pins: WriterPin[] = [];
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: true } },
      }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft(pins) } }),
      "POST /reviews/120/pins": () => {
        pins = [
          {
            id: "7",
            page_path: "/",
            comment: "文字が小さい",
            screenshot_url: null,
            page_x: 195,
            page_y: 400,
            viewport_w: 390,
            viewport_h: 844,
          },
        ];
        return { status: 201, body: { data: { id: "7" } } };
      },
    });
    renderAt("/projects/ofukuro/try");
    const frame = await screen.findByTitle("おふくろの味の画面");
    // レビュー欄と付箋の一覧は出さない
    expect(screen.queryByRole("complementary", { name: "レビュー" })).toBeNull();
    expect(screen.queryByRole("button", { name: "付箋を貼る場所を選ぶ" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "付箋を貼る（いま0枚）" }));
    expect(screen.getByText("付箋を貼りたい場所を押してください")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "付箋を貼る場所を選ぶ" }), {
      clientX: 195,
      clientY: 400,
      detail: 1,
    });
    const sheet = await screen.findByRole("dialog", { name: "付箋1を書く" });
    await userEvent.type(screen.getByLabelText("気になったこと"), "文字が小さい");
    await userEvent.click(screen.getByRole("button", { name: "貼る" }));

    expect(
      await screen.findByRole("button", { name: "付箋を貼る（いま1枚）" }),
    ).toBeInTheDocument();
    expect(sheet).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "付箋を貼る場所を選ぶ" })).toBeNull();
    // 同じ枠のまま（作り直していない）
    expect(screen.getByTitle("おふくろの味の画面")).toBe(frame);
    const sent = JSON.parse(
      String(calls.find((c) => c.key === "POST /reviews/120/pins")?.init?.body),
    );
    expect(sent).toMatchObject({
      comment: "文字が小さい",
      page_xy: [195, 400],
      viewport: [390, 844],
    });
  });

  it("付箋モードは×でやめられ、メニューから見直して送る画面と場所なしの付箋に進める", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: true } },
      }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
    });
    renderAt("/projects/ofukuro/try");
    await userEvent.click(await screen.findByRole("button", { name: "付箋を貼る（いま0枚）" }));
    // 付箋モードのあいだは、×の丸の上に紙飛行機の丸を出し、押すだけで見直して送る画面へ進める
    expect(screen.getByRole("link", { name: "付箋0枚を見直して送る" })).toHaveAttribute(
      "href",
      "/reviews/120/edit",
    );
    await userEvent.click(screen.getByRole("button", { name: "やめる" }));
    expect(screen.queryByRole("link", { name: "付箋0枚を見直して送る" })).toBeNull();
    expect(screen.queryByText("付箋を貼りたい場所を押してください")).toBeNull();

    fireEvent.contextMenu(screen.getByRole("button", { name: "付箋を貼る（いま0枚）" }));
    expect(screen.getByRole("link", { name: /見直して送る（付箋0枚）/ })).toHaveAttribute(
      "href",
      "/reviews/120/edit",
    );
    await userEvent.click(screen.getByRole("button", { name: "場所を決めずに書く" }));
    expect(screen.getByRole("dialog", { name: "付箋1を書く（場所なし）" })).toBeInTheDocument();
  });

  it("引いて離した場所を端末に覚え、近い方の端に寄せる", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: true } },
      }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
    });
    renderAt("/projects/ofukuro/try");
    const button = await screen.findByRole("button", { name: "付箋を貼る（いま0枚）" });
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(new DOMRect(320, 700, 56, 56));
    fireEvent.pointerDown(button, { clientX: 340, clientY: 720, pointerId: 1 });
    fireEvent.pointerMove(button, { clientX: 60, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(button, { clientX: 60, clientY: 200, pointerId: 1 });
    fireEvent.click(button, { detail: 1 });
    // 引いたあとの離しは、押したことにしない
    expect(screen.queryByText("付箋を貼りたい場所を押してください")).toBeNull();
    expect(JSON.parse(localStorage.getItem("fbp.try.note-button") ?? "{}").side).toBe("left");
  });

  it("枠に出せない作品は、選んだスクリーンショットの上の場所に付箋を貼り、写真も送る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: false } },
      }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
      "POST /reviews/120/pins": () => ({ status: 201, body: { data: { id: "9" } } }),
      "POST /reviews/120/pins/9/screenshot": () => ({ status: 204 }),
    });
    renderAt("/projects/ofukuro/try");
    expect(await screen.findByText(/この作品はここに出せません/)).toBeInTheDocument();
    expect(screen.queryByTitle(/の画面$/)).toBeNull();
    expect(screen.getByRole("link", { name: /作品を新しいタブで開く/ })).toBeInTheDocument();

    const file = new File(["x"], "shot.png", { type: "image/png" });
    await userEvent.upload(screen.getByLabelText("スクリーンショットを選ぶ"), file);
    expect(await screen.findByText(/AIが画面を読み取るために送られます/)).toBeInTheDocument();

    const board = screen.getByRole("button", { name: "写真の上の、付箋を貼る場所を選ぶ" });
    vi.spyOn(board.parentElement!, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 50, 400, 800),
    );
    fireEvent.click(board, { clientX: 100, clientY: 250, detail: 1 });
    await screen.findByRole("dialog", { name: "付箋1を書く" });
    await userEvent.type(screen.getByLabelText("気になったこと"), "ボタンが小さい");
    await userEvent.click(screen.getByRole("button", { name: "貼る" }));

    await waitFor(() =>
      expect(calls.some((c) => c.key === "POST /reviews/120/pins/9/screenshot")).toBe(true),
    );
    const sent = JSON.parse(
      String(calls.find((c) => c.key === "POST /reviews/120/pins")?.init?.body),
    );
    // 表示の400×800を、送る写真の800×1600に直して送る
    expect(sent).toMatchObject({
      comment: "ボタンが小さい",
      page_xy: [200, 400],
      viewport: [800, 1600],
    });
  });
});

describe("S-19 パソコンの枠の形で枠に出せない作品", () => {
  it("スクリーンショットから貼るを出し、選んだ写真の上で押した場所のすぐ横に付箋を出す", async () => {
    URL.revokeObjectURL = vi.fn();
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": () => ({
        status: 200,
        body: { data: { frameable: false } },
      }),
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
    });
    renderAt("/projects/ofukuro/try");
    // パソコンではレビュー欄を残す
    expect(await screen.findByRole("complementary", { name: "レビュー" })).toBeInTheDocument();
    await userEvent.upload(
      screen.getByLabelText("スクリーンショットを選ぶ"),
      new File(["x"], "shot.png", { type: "image/png" }),
    );
    const board = await screen.findByRole("button", { name: "写真の上の、付箋を貼る場所を選ぶ" });
    // 写真を選んだら、右の場所なしの付箋は閉じる
    expect(screen.queryByRole("form", { name: "付箋1" })).toBeNull();
    vi.spyOn(board.parentElement!, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 400, 800),
    );
    fireEvent.click(board, { clientX: 10, clientY: 10, detail: 1 });
    // 下から出す欄ではなく、押した場所のすぐ横に1枚だけ出す
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("form", { name: "付箋1" })).toHaveLength(1);
  });
});

describe("選んだ写真の大きさ", () => {
  it("幅だけを上限まで縮め、縦横の比を保つ", () => {
    expect(fitWidth(1080, 2340, 1280)).toEqual({ width: 1080, height: 2340 });
    expect(fitWidth(2560, 1440, 1280)).toEqual({ width: 1280, height: 720 });
  });
});
