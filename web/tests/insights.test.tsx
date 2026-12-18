import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Insights, InsightsReviews, ProjectDetail } from "../src/api/types";
import { formatDuration, placeWords } from "../src/features/insights/DataTab";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });

const project: ProjectDetail = {
  id: "12",
  slug: "ofukuro",
  title: "おふくろの味",
  summary: "",
  deploy_url: "https://ofukuro.example.app",
  thumbnail_url: null,
  tags: [],
  origin: { type: "hackathon", label: null },
  review_count: 2,
  last_activity_at: null,
  widget_connected: true,
  members: [{ id: "3", display_name: "まお" }],
  description: null,
  repo_url: null,
  visibility: "public",
  my_role: "owner",
};

const noReviews: InsightsReviews = {
  submitted: 0,
  drafts: 0,
  devices: { pc: 0, mobile: 0, tablet: 0, unknown: 0 },
  pins: 0,
  fixed_pins: 0,
  median_duration_sec: null,
  flow: { started: 0, with_pins: 0, sent: 0 },
  daily: [],
  screens: [],
  pin_map: null,
  timing: [],
};

const someReviews: InsightsReviews = {
  submitted: 3,
  drafts: 1,
  devices: { pc: 2, mobile: 1, tablet: 0, unknown: 0 },
  pins: 4,
  fixed_pins: 1,
  median_duration_sec: 450,
  flow: { started: 4, with_pins: 3, sent: 3 },
  daily: [
    { date: "2026-12-15", reviews: 1 },
    { date: "2026-12-16", reviews: 2 },
  ],
  screens: [
    { path: "/register", pins: 3, reviewers: 2, fixed: 1 },
    { path: "/", pins: 1, reviewers: 1, fixed: 0 },
  ],
  pin_map: {
    path: "/register",
    device: "pc",
    pins: 2,
    points: [
      [0.9, 0.1],
      [0.85, 0.2],
    ],
  },
  timing: [
    { until_sec: 60, pins: 1 },
    { until_sec: 180, pins: 0 },
    { until_sec: 600, pins: 2 },
    { until_sec: null, pins: 1 },
  ],
};

const insights = (over: Partial<Insights> = {}): Insights => ({
  reviews: noReviews,
  period: { days: "30", from: "2026-11-16", to: "2026-12-16" },
  tracking_enabled: true,
  truncated: false,
  sessions: 132,
  reviewer_sessions: 9,
  avg_session_sec: 95,
  devices: { pc: 80, mobile: 48, tablet: 4, unknown: 0 },
  daily: [
    { date: "2026-12-15", sessions: 12 },
    { date: "2026-12-16", sessions: 20 },
  ],
  pages: [
    {
      path: "/",
      sessions: 132,
      pageviews: 150,
      avg_duration_sec: 21,
      avg_scroll_depth: 48,
      exit_rate: 0.41,
      clicks: 210,
      errors: 0,
    },
    {
      path: "/register",
      sessions: 54,
      pageviews: 60,
      avg_duration_sec: 63,
      avg_scroll_depth: null,
      exit_rate: 0.62,
      clicks: 95,
      errors: 3,
    },
  ],
  funnel: [
    { path: "/", sessions: 132 },
    { path: "/register", sessions: 54 },
  ],
  dead_clicks: [{ path: "/register", selector: "form > button.primary", sessions: 7 }],
  heatmap: { path: "/", device: "pc", grid: 20, clicks: 30, cells: [[18, 1, 30]] },
  ...over,
});

describe("S-08 データタブ", () => {
  it("数字、日ごと、画面ごとの表、ファネル、空振り、ヒートマップを出す", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/insights?days=30&device=pc": () => ({
        status: 200,
        body: { data: insights() },
      }),
      "GET /projects/ofukuro/insights?days=7&device=pc": () => ({
        status: 200,
        body: { data: insights({ sessions: 20 }) },
      }),
      "GET /projects/ofukuro/insights?days=7&device=pc&path=%2Fregister": () => ({
        status: 200,
        body: {
          data: insights({
            sessions: 20,
            heatmap: { path: "/register", device: "pc", grid: 20, clicks: 5, cells: [[0, 19, 5]] },
          }),
        },
      }),
      "GET /projects/ofukuro/insights?days=7&device=mobile&path=%2Fregister": () => ({
        status: 200,
        body: {
          data: insights({
            sessions: 20,
            heatmap: { path: "/register", device: "mobile", grid: 20, clicks: 0, cells: [] },
          }),
        },
      }),
    });
    renderAt("/projects/ofukuro/dashboard?tab=data");

    expect(await screen.findByRole("tab", { name: "データ" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await screen.findByText("1分35秒")).toBeInTheDocument();
    expect(screen.getByText("PC 80・スマホ 48")).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "日ごとのセッション" })).toBeInTheDocument();

    const pages = screen.getAllByRole("rowheader");
    expect(pages.map((r) => r.textContent)).toEqual([
      "/のヒートマップを見る",
      "/registerのヒートマップを見る",
    ]);
    // 離脱率の高い順に並べ替える
    await userEvent.click(screen.getByRole("button", { name: "離脱率の高い順" }));
    expect(screen.getAllByRole("rowheader").map((r) => r.textContent)).toEqual([
      "/registerのヒートマップを見る",
      "/のヒートマップを見る",
    ]);

    expect(screen.getByText("（前の画面から41%）")).toBeInTheDocument();
    expect(screen.getByText("form > button.primary")).toBeInTheDocument();
    expect(
      screen.getByText("クリック30回。いちばん多いのは画面の右上あたり（30回）です。"),
    ).toBeInTheDocument();

    // 期間を変える
    await userEvent.click(screen.getByRole("button", { name: "7日" }));
    await waitFor(() =>
      expect(calls.some((c) => c.key === "GET /projects/ofukuro/insights?days=7&device=pc")).toBe(
        true,
      ),
    );
    // 画面とスマホを選ぶと、その画面のヒートマップを取り直す
    await userEvent.click(
      await screen.findByRole("button", { name: /^\/register\s*のヒートマップを見る$/ }),
    );
    expect(await screen.findByText(/いちばん多いのは画面の左下あたり/)).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByRole("group", { name: "端末" })).getByRole("button", { name: "スマホ" }),
    );
    expect(
      await screen.findByText("この画面と端末では、まだクリックの記録がありません。"),
    ).toBeInTheDocument();
  });

  it("ウィジェットがなくても、レビューと付箋から数を出す", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/insights?days=30&device=pc": () => ({
        status: 200,
        body: {
          data: insights({
            tracking_enabled: false,
            sessions: 0,
            pages: [],
            funnel: [],
            heatmap: null,
            reviews: someReviews,
          }),
        },
      }),
      "GET /projects/ofukuro/insights?days=30&device=pc&pin_path=%2F": () => ({
        status: 200,
        body: {
          data: insights({
            sessions: 0,
            reviews: { ...someReviews, pin_map: { path: "/", device: "pc", pins: 0, points: [] } },
          }),
        },
      }),
    });
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard?tab=data");
    const part = (await screen.findByRole("heading", { name: "レビューから分かること" })).closest(
      "section",
    )!;
    expect(within(part).getByText("3件")).toBeInTheDocument();
    expect(within(part).getByText("1件あたり1.3枚")).toBeInTheDocument();
    expect(within(part).getByText("7分30秒")).toBeInTheDocument();
    expect(within(part).getByText("付箋の25%")).toBeInTheDocument();
    expect(within(part).getByText(/送らずに止まっている書きかけが1件/)).toBeInTheDocument();
    expect(within(part).getByText("3〜10分")).toBeInTheDocument();
    expect(within(part).getByText("10分より後")).toBeInTheDocument();
    expect(
      within(part).getByText(/付箋2枚。いちばん多いのは画面の右上あたり（2枚）/),
    ).toBeInTheDocument();
    expect(within(part).getAllByTestId("pin-dot")).toHaveLength(2);
    // ウィジェットのない作品では、作品の中での動きは案内だけ
    expect(screen.getByText(/ウィジェットを入れている作品だけに出ます/)).toBeInTheDocument();

    await user.click(within(part).getByRole("button", { name: /^トップ\s?の付箋の場所を見る$/ }));
    await waitFor(() => expect(calls.some((c) => c.key.endsWith("pin_path=%2F"))).toBe(true));
    expect(await screen.findByText(/まだ場所の分かる付箋がありません/)).toBeInTheDocument();
  });

  it("行動ログを取っていない作品と、まだ記録がない作品には案内を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/insights?days=30&device=pc": () => ({
        status: 200,
        body: {
          data: insights({
            tracking_enabled: false,
            sessions: 0,
            pages: [],
            funnel: [],
            heatmap: null,
          }),
        },
      }),
    });
    renderAt("/projects/ofukuro/dashboard?tab=data");
    expect(
      await screen.findByText(
        "どの画面をどれくらい見たかは、ウィジェットを入れている作品だけに出ます。",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("この期間に届いたレビューはまだありません。")).toBeInTheDocument();
    // ウィジェットの設定の画面はなくしたので、そこへのリンクは出さない
    expect(screen.queryByRole("link", { name: /ウィジェット/ })).not.toBeInTheDocument();
  });
});

describe("データタブの言葉", () => {
  it("時間と場所を言葉にする", () => {
    expect([
      formatDuration(null),
      formatDuration(21),
      formatDuration(60),
      formatDuration(95),
    ]).toEqual(["—", "21秒", "1分", "1分35秒"]);
    expect([
      placeWords(0, 0, 20),
      placeWords(10, 10, 20),
      placeWords(10, 19, 20),
      placeWords(19, 10, 20),
    ]).toEqual(["左上あたり", "まんなかあたり", "まんなかの下あたり", "右のまんなかあたり"]);
  });
});
