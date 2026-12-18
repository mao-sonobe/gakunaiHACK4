import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { MyReview, WriterPin } from "../src/api/types";
import { frameUrl } from "../src/features/overlay/frame";
import { pinRatio, placeLabel } from "../src/features/reviews/PinPlace";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const pin: WriterPin = {
  id: "7",
  page_path: "/",
  comment: "文字が小さい",
  screenshot_url: null,
  page_x: 300,
  page_y: 50,
  viewport_w: 400,
  viewport_h: 600,
};
const frameable = () => ({ status: 200, body: { data: { frameable: true } } });
const draft = (pins: WriterPin[]): MyReview => ({
  id: "120",
  project_id: "12",
  project: {
    slug: "ofukuro",
    title: "おふくろの味",
    deploy_url: "https://ofukuro.example.app",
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

describe("S-19 上から付箋を貼る", () => {
  it("作品を枠の中に出し、押した場所とコメントを送る", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 100, 400, 600),
    );
    let pins: WriterPin[] = [];
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": frameable,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft(pins) } }),
      "POST /reviews/120/pins": () => {
        pins = [pin];
        return { status: 201, body: { data: { id: "7" } } };
      },
      "DELETE /reviews/120/pins/7": () => {
        pins = [];
        return { status: 204 };
      },
    });
    renderAt("/projects/ofukuro/try");
    const frame = await screen.findByTitle("おふくろの味の画面");
    expect(frame).toHaveAttribute("src", "https://ofukuro.example.app/");
    expect(frame.getAttribute("sandbox")).not.toContain("top-navigation");

    await userEvent.click(screen.getByRole("button", { name: "付箋を貼る" }));
    fireEvent.click(screen.getByRole("button", { name: "付箋を貼る場所を選ぶ" }), {
      clientX: 300,
      clientY: 150,
      detail: 1,
    });
    await userEvent.type(await screen.findByLabelText("気になったこと"), "文字が小さい");
    await userEvent.click(screen.getByRole("button", { name: "貼る" }));
    expect(await screen.findByRole("link", { name: "付箋1枚を見直して送る" })).toHaveAttribute(
      "href",
      "/reviews/120/edit",
    );
    const sent = calls.find((c) => c.key === "POST /reviews/120/pins");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      comment: "文字が小さい",
      page_xy: [300, 50],
      viewport: [400, 600],
    });

    vi.restoreAllMocks();
  });

  it("付箋の下の＋をつまんで作品の上に落とすと、その場所に付箋が書ける", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 100, 400, 600),
    );
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": frameable,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
      "POST /reviews/120/pins": () => ({ status: 201, body: { data: { id: "7" } } }),
    });
    renderAt("/projects/ofukuro/try");
    await screen.findByTitle("おふくろの味の画面");

    // jsdomにはPointerEventがないので、座標を持てるMouseEventで代える
    vi.stubGlobal("PointerEvent", MouseEvent);
    const grab = screen.getByRole("button", { name: "付箋を貼る" });
    fireEvent.pointerDown(grab, { clientX: 500, clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(grab, { clientX: 300, clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(grab, { clientX: 300, clientY: 150, pointerId: 1 });
    await userEvent.type(await screen.findByLabelText("気になったこと"), "文字が小さい");
    await userEvent.click(screen.getByRole("button", { name: "貼る" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /reviews/120/pins")).toBe(true));
    const sent = calls.find((c) => c.key === "POST /reviews/120/pins");
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ page_xy: [300, 50] });

    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("画面のURLは書かせずに送る。スマホの大きさでも見られる", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 390, 844),
    );
    let pins: WriterPin[] = [];
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": frameable,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft(pins) } }),
      "POST /reviews/120/pins": () => {
        pins = [...pins, { ...pin, id: String(pins.length + 7) }];
        return { status: 201, body: { data: { id: String(pins.length + 6) } } };
      },
    });
    renderAt("/projects/ofukuro/try");
    await screen.findByTitle("おふくろの味の画面");

    const tools = screen.getByRole("toolbar", { name: "付箋の道具" });
    const phone = within(tools).getByRole("button", { name: "スマホの大きさで見る" });
    await userEvent.click(phone);
    expect(phone).toHaveAttribute("aria-pressed", "true");
    expect(within(tools).getByRole("button", { name: "パソコンの大きさで見る" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await userEvent.click(screen.getByRole("button", { name: "付箋を貼る" }));
    const place = () =>
      fireEvent.click(screen.getByRole("button", { name: "付箋を貼る場所を選ぶ" }), {
        clientX: 100,
        clientY: 200,
        detail: 1,
      });
    place();
    // どの画面かは書いてもらわない
    await screen.findByLabelText("気になったこと");
    expect(screen.queryByLabelText(/^画面/)).not.toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("気になったこと"), "ボタンが小さい");
    await userEvent.click(screen.getByRole("button", { name: "貼る" }));
    await screen.findByRole("link", { name: "付箋1枚を見直して送る" });

    const sent = calls.filter((c) => c.key === "POST /reviews/120/pins");
    const body = JSON.parse(String(sent[0]?.init?.body));
    expect(body).toMatchObject({ viewport: [390, 844] });
    expect(body).not.toHaveProperty("page_path");
    vi.restoreAllMocks();
  });

  it("作者は自分の作品に付箋を貼れないので、理由を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": frameable,
      "POST /projects/ofukuro/reviews": () => ({
        status: 403,
        body: { error: { code: "forbidden", message: "自分の作品はレビューできません" } },
      }),
    });
    renderAt("/projects/ofukuro/try");
    expect(await screen.findByRole("alert")).toHaveTextContent("自分の作品はレビューできません");
  });

  it("StrictModeでも先へ進み、下書きは1回だけ作る。前のフォームの入口も使ってレビューする画面へ移る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": frameable,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
    });
    const router = renderAt("/projects/ofukuro/review", { strict: true });
    await waitFor(() => expect(calls.some((c) => c.key === "GET /reviews/120")).toBe(true));
    expect(router.state.location.pathname).toBe("/projects/ofukuro/try");
    expect(calls.filter((c) => c.key === "POST /projects/ofukuro/reviews")).toHaveLength(1);
  });

  it("枠に出せない作品でも、サイトを開いて場所なしの付箋を書ける", async () => {
    const http = {
      ...draft([]),
      project: { ...draft([]).project!, deploy_url: "http://a.example/" },
    };
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/frame-check": frameable,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: http } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: http } }),
      "POST /reviews/120/pins": () => ({ status: 201, body: { data: { ...pin, id: "9" } } }),
    });
    renderAt("/projects/ofukuro/try");
    expect(await screen.findByText(/この作品はここに出せません/)).toBeInTheDocument();
    expect(screen.queryByTitle(/の画面$/)).toBeNull();
    expect(screen.queryByRole("button", { name: "付箋を貼る" })).toBeNull();
    expect(screen.getByRole("link", { name: /おふくろの味/ })).toHaveAttribute(
      "href",
      "http://a.example/",
    );
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("気になったこと"), "読み込みが遅い");
    await user.click(screen.getByRole("button", { name: "貼る" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /reviews/120/pins")).toBe(true));
    const sent = JSON.parse(
      String(calls.find((c) => c.key === "POST /reviews/120/pins")?.init?.body),
    );
    expect(sent).toMatchObject({ comment: "読み込みが遅い", page_xy: [0, 0], viewport: [0, 0] });
  });

  it("枠に出せるURLにする", () => {
    expect(frameUrl("http://a.example/")).toBeNull();
    // この画面も作品も手元のhttpで動かす確かめでは、枠に出す
    expect(frameUrl("http://localhost:8090/")).toBe("http://localhost:8090/");
    expect(frameUrl("よくない")).toBeNull();
    expect(frameUrl("https://a.example/x?y=1")).toBe("https://a.example/x?y=1");
    expect(frameUrl("https://a.streamlit.app/")).toBe("https://a.streamlit.app/?embed=true");
  });

  it("貼った場所を言葉にする。大きさが分からない付箋や、画面の外の付箋は出さない", () => {
    const at = pinRatio(pin);
    expect(at && placeLabel(at)).toBe("画面の右上あたり");
    expect(placeLabel({ x: 0.5, y: 0.5 })).toBe("画面の中央あたり");
    expect(pinRatio({ ...pin, viewport_w: 0 })).toBeNull();
    expect(pinRatio({ ...pin, page_y: 900 })).toBeNull();
    expect(pinRatio({ ...pin, page_y: 900, scroll_y: 600 })).toEqual({ x: 0.75, y: 0.5 });
  });
});

describe("S-09 付箋を見直して整える", () => {
  it("はがす、1つ上へ移す", async () => {
    const second: WriterPin = { ...pin, id: "8", comment: "色がよい" };
    let pins = [pin, second];
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({
        status: 200,
        body: { data: { ...draft(pins), rules: { edit_hours: 24 } } },
      }),
      "PUT /reviews/120/pins/order": () => {
        pins = [second, pin];
        return { status: 204 };
      },
      "DELETE /reviews/120/pins/8": () => {
        pins = [pin];
        return { status: 204 };
      },
    });
    renderAt("/reviews/120/edit");
    expect(await screen.findByRole("heading", { name: "おふくろの味" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "付箋2を1つ上へ" }));
    await waitFor(() => expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("色がよい"));
    const put = calls.find((c) => c.key === "PUT /reviews/120/pins/order");
    expect(JSON.parse(String(put?.init?.body))).toEqual({ ids: ["8", "7"] });
    await userEvent.click(screen.getByRole("button", { name: "付箋1をはがす" }));
    expect(await screen.findByRole("region", { name: "貼った付箋（1枚）" })).not.toHaveTextContent(
      "色がよい",
    );
  });
});
