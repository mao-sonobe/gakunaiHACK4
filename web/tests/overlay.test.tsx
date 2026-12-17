import { fireEvent, screen, waitFor } from "@testing-library/react";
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
    expect(
      await screen.findByRole("link", { name: "レビューを仕上げる（付箋1枚）" }),
    ).toHaveAttribute("href", "/reviews/120/edit");
    const sent = calls.find((c) => c.key === "POST /reviews/120/pins");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      comment: "文字が小さい",
      page_xy: [300, 50],
      viewport: [400, 600],
    });

    await userEvent.click(screen.getByRole("button", { name: "最後の付箋をはがす" }));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "レビューを仕上げる" })).toBeInTheDocument(),
    );
    vi.restoreAllMocks();
  });

  it("作者は自分の作品に付箋を貼れないので、理由を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "POST /projects/ofukuro/reviews": () => ({
        status: 403,
        body: { error: { code: "forbidden", message: "自分の作品はレビューできません" } },
      }),
    });
    renderAt("/projects/ofukuro/try");
    expect(await screen.findByRole("alert")).toHaveTextContent("自分の作品はレビューできません");
  });

  it.each(["/projects/ofukuro/try", "/projects/ofukuro/review"])(
    "StrictModeでも先へ進み、下書きは1回だけ作る（%s）",
    async (path) => {
      const calls = mockFetch({
        "GET /auth/me": loggedIn,
        "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft([]) } }),
        "GET /reviews/120": () => ({ status: 200, body: { data: draft([]) } }),
      });
      renderAt(path, { strict: true });
      await waitFor(() => expect(calls.some((c) => c.key === "GET /reviews/120")).toBe(true));
      expect(calls.filter((c) => c.key === "POST /projects/ofukuro/reviews")).toHaveLength(1);
    },
  );

  it("枠に出せるURLにする", () => {
    expect(frameUrl("http://a.example/")).toBeNull();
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
