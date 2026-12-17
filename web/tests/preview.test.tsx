import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { MyReview } from "../src/api/types";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });

const draft: MyReview = {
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
  pins: [
    {
      id: "7",
      page_path: "/",
      comment: "ウィジェットから",
      screenshot_url: null,
      source: "widget",
    },
  ],
};

const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));

describe("S-19 プレビューの上で付箋を貼る", () => {
  it("作品を枠の中に出し、押した場所に付箋を貼って一覧に足す", async () => {
    let current = draft;
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: current } }),
      "POST /reviews/120/pins": (init) => {
        const b = body(init);
        current = {
          ...draft,
          pins: [
            ...(draft.pins ?? []),
            {
              id: "8",
              page_path: b.page_path,
              comment: b.comment,
              screenshot_url: null,
              source: "preview",
              xy: b.xy,
              viewport: b.viewport,
            },
          ],
        };
        return { status: 201, body: { data: { id: "8" } } };
      },
    });
    renderAt("/reviews/120/preview");

    const frame = await screen.findByTitle("おふくろの味（作品の画面）");
    expect(frame).toHaveAttribute("src", "https://ofukuro.example.app");
    // この画面には触れないように、sandbox で開く
    expect(frame.getAttribute("sandbox")).toContain("allow-scripts");
    expect(frame.getAttribute("sandbox")).not.toContain("allow-top-navigation");

    // 操作するときは、上に重ねる面がない
    expect(screen.queryByRole("button", { name: /ここに付箋を貼る/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "付箋を貼る" }));
    expect(screen.getByRole("button", { name: "付箋を貼る" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const layer = screen.getByRole("button", { name: /ここに付箋を貼る/ });
    fireEvent.click(layer, { clientX: 120, clientY: 80, detail: 1 });

    const form = await screen.findByRole("heading", { name: "付箋を書く" });
    const card = form.closest("form")!;
    await userEvent.type(within(card).getByLabelText(/気になったこと/), "保存ボタンが見つからない");
    const path = within(card).getByLabelText("画面");
    await userEvent.clear(path);
    await userEvent.type(path, "/recipes/new");
    await userEvent.click(within(card).getByRole("button", { name: "貼る" }));

    await waitFor(() => expect(calls.some((c) => c.key === "POST /reviews/120/pins")).toBe(true));
    const sent = body(calls.find((c) => c.key === "POST /reviews/120/pins")!.init);
    expect(sent).toMatchObject({ comment: "保存ボタンが見つからない", page_path: "/recipes/new" });
    expect(sent.xy).toHaveLength(2);
    // 枠の幅ではなく、作品に見せているパソコンの画面の大きさを送る
    expect(sent.viewport).toEqual([1280, 800]);

    const list = await screen.findByRole("region", { name: "貼った付箋（2枚）" });
    expect(within(list).getByText("保存ボタンが見つからない")).toBeInTheDocument();
    // 外せるのは、この画面で貼った付箋だけ
    expect(within(list).getAllByRole("button", { name: /外す/ })).toHaveLength(1);
  });

  it("スマホに切り替えると、作品にはスマホの大きさの画面として見せる", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: draft } }),
      "POST /reviews/120/pins": () => ({ status: 201, body: { data: { id: "9" } } }),
    });
    renderAt("/reviews/120/preview");
    expect(
      await screen.findByText("パソコンの画面（1280×800）で表示しています"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "スマホ" }));
    expect(screen.getByText("スマホの画面（390×844）で表示しています")).toBeInTheDocument();
    const frame = screen.getByTitle("おふくろの味（作品の画面）");
    expect(frame.parentElement).toHaveStyle({ width: "390px", height: "844px" });

    await userEvent.click(screen.getByRole("button", { name: "付箋を貼る" }));
    fireEvent.click(screen.getByRole("button", { name: /ここに付箋を貼る/ }), { detail: 0 });
    await userEvent.type(await screen.findByLabelText(/気になったこと/), "文字が小さい");
    await userEvent.click(screen.getByRole("button", { name: "貼る" }));
    await waitFor(() => expect(calls.some((c) => c.key === "POST /reviews/120/pins")).toBe(true));
    // キーボードで貼ると、画面のまんなか
    expect(body(calls.find((c) => c.key === "POST /reviews/120/pins")!.init)).toMatchObject({
      xy: [195, 422],
      viewport: [390, 844],
    });
  });

  it("作者がスマホを選んだ作品は、最初からスマホの大きさで開く", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({
        status: 200,
        body: { data: { ...draft, project: { ...draft.project!, preview_device: "mobile" } } },
      }),
    });
    renderAt("/reviews/120/preview");
    expect(await screen.findByText("スマホの画面（390×844）で表示しています")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "スマホ" })).toHaveAttribute("aria-pressed", "true");
  });

  it("サーバーのエラーは入力欄の下に出し、入力は残す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({ status: 200, body: { data: draft } }),
      "POST /reviews/120/pins": () => ({
        status: 422,
        body: {
          error: {
            code: "validation_failed",
            message: "入力を確かめてください",
            fields: { page_path: "画面は / で始まる形で書いてください（例：/register）" },
          },
        },
      }),
    });
    renderAt("/reviews/120/preview");
    await userEvent.click(await screen.findByRole("button", { name: "付箋を貼る" }));
    // キーボードで押したときは detail が 0 になる
    fireEvent.click(screen.getByRole("button", { name: /ここに付箋を貼る/ }), { detail: 0 });
    await userEvent.type(await screen.findByLabelText(/気になったこと/), "動かない");
    await userEvent.click(screen.getByRole("button", { name: "貼る" }));
    expect(
      await screen.findByText("画面は / で始まる形で書いてください（例：/register）"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/気になったこと/)).toHaveValue("動かない");
  });

  it("提出したレビューでは付箋を貼れない", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /reviews/120": () => ({
        status: 200,
        body: { data: { ...draft, status: "submitted", editable_until: null } },
      }),
    });
    renderAt("/reviews/120/preview");
    expect(
      await screen.findByText(/提出済みなので、付箋を足したり外したりできません/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "付箋を貼る" })).toBeNull();
  });

  it("作品のページの「この画面で使ってレビューする」は、下書きを作ってプレビューへ移る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "POST /projects/ofukuro/reviews": () => ({ status: 201, body: { data: draft } }),
      "GET /reviews/120": () => ({ status: 200, body: { data: draft } }),
    });
    const router = renderAt("/projects/ofukuro/review?mode=preview");
    await waitFor(() => expect(router.state.location.pathname).toBe("/reviews/120/preview"));
    expect(calls.filter((c) => c.key === "POST /projects/ofukuro/reviews")).toHaveLength(1);
  });
});
