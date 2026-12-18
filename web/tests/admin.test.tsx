import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AdminDashboard, AdminReport } from "../src/api/types";
import { ratio, stepPoints } from "../src/pages/admin/AdminDashboardPage";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const as = (role: "admin" | "member") => () => ({
  status: 200,
  body: { data: { user: { ...sampleUser, role }, csrf_token: "t" } },
});

const group = {
  projects: 10,
  stopped: 2,
  at_30_days: 0.9,
  steps: [{ day: 12, at_risk: 10, stopped: 1, survival: 0.9 }],
};

const dashboard = (small: boolean): AdminDashboard => ({
  computed_at: "2026-12-16T03:00:00.000Z",
  small_sample: small,
  metrics: {
    projects: { count: 12, by_origin: { hackathon: 9, personal: 3 } },
    reviews: { count: 30, reviewers: 11, median_per_project: 2 },
    updated_after_review: { confirmed: 3, broad: 6, received_review: 10, broad_rate: 0.6 },
    days_to_update: { median: 4, updated: 6, not_yet: 4 },
    active_after_month: { active: 5, eligible: 8, rate: 0.625 },
  },
  platform: {
    reviewer_share: { reviewers: 11, members: 20, period_days: 30, rate: 0.55 },
    zero_review_projects: { count: 2, days: 14 },
    helpful: { unlocked: 0, helpful: 0, rate: null },
  },
  post_unlock: {
    mode: "all_after_one",
    teams: 10,
    total: { written: 30, after_unlock: 18, rate: 0.6 },
    settled: { teams: 6, written: 20, after_unlock: 13, rate: 0.65 },
  },
  survival: {
    inactive_days: 30,
    all: group,
    with_reviews: group,
    without_reviews: { ...group, steps: [] },
  },
});

describe("割合の見せ方", () => {
  it("作品が少ないうちは数、多ければ割合と数、分母が0ならまだありません", () => {
    expect(ratio(6, 10, 0.6, true, "作品")).toBe("6/10作品");
    expect(ratio(6, 10, 0.6, false, "作品")).toBe("60%（6/10作品）");
    expect(ratio(0, 0, null, false, "件")).toBe("まだありません");
  });

  it("生存曲線は100%から始まり、止まった日に下がって終わりまでのびる", () => {
    const pts = stepPoints(group, 90).split(" ");
    expect(pts).toHaveLength(4);
    // 2点目と3点目は同じ日（縦に下がる）
    expect(pts[1].split(",")[0]).toBe(pts[2].split(",")[0]);
  });
});

describe("S-17 運営：ダッシュボード", () => {
  it("運営には数字と生存曲線の表を出し、集計し直せる", async () => {
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/dashboard": () => ({ status: 200, body: { data: dashboard(true) } }),
      "GET /admin/dashboard?refresh=1": () => ({ status: 200, body: { data: dashboard(false) } }),
    });
    renderAt("/admin");
    const key = await screen.findByRole("region", { name: "レビューのあとに更新された作品" });
    expect(within(key).getByText("6/10作品")).toBeInTheDocument();
    expect(screen.getByText(/割合ではなく数で出しています/)).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "作品が続いている割合の表" })).toBeInTheDocument();
    // 分母が0の指標
    expect(screen.getByText("まだありません")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "集計し直す" }));
    await waitFor(() => expect(within(key).getByText("60%（6/10作品）")).toBeInTheDocument());
    expect(calls.some((c) => c.key === "GET /admin/dashboard?refresh=1")).toBe(true);
  });

  it("運営でなければ画面があることも見せない", async () => {
    const calls = mockFetch({ "GET /auth/me": as("member") });
    renderAt("/admin");
    expect(await screen.findByRole("heading", { name: /見つかりません/ })).toBeInTheDocument();
    expect(calls.some((c) => c.key.startsWith("GET /admin"))).toBe(false);
  });
});

const report: AdminReport = {
  id: "5",
  reason: "abuse",
  detail: "言い方がきつい",
  created_at: "2026-12-16T03:00:00.000Z",
  reporter: { id: "9", display_name: "けん" },
  resolved_at: null,
  resolution: null,
  report_count: 2,
  project: { slug: "ofukuro", title: "おふくろの味" },
  review: {
    id: "88",
    status: "submitted",
    reviewer: { id: "4", display_name: "たろう" },
    is_anonymous: true,
    submitted_at: "2026-12-15T03:00:00.000Z",
    one_fix: "全部だめ",
    stuck_point: "",
    good_point: "",
    free_text: "",
    pins: [],
  },
};

describe("S-18 運営：通報", () => {
  it("通報とレビューの中身を出し、確かめてから隠す", async () => {
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/reports?status=open": () => ({ status: 200, body: { data: [report] } }),
      "PATCH /admin/reports/5": () => ({ status: 200, body: { data: {} } }),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt("/admin/reports");
    expect(await screen.findByText("全部だめ")).toBeInTheDocument();
    expect(screen.getByText(/このレビューへの通報2件/)).toBeInTheDocument();
    expect(screen.getByText(/作者には匿名で見えています/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "レビューを隠す" }));
    expect(confirm).toHaveBeenCalled();
    await waitFor(() => expect(calls.some((c) => c.key === "PATCH /admin/reports/5")).toBe(true));
    const sent = calls.find((c) => c.key === "PATCH /admin/reports/5")!.init;
    expect(JSON.parse(String(sent?.body))).toEqual({ resolution: "hidden" });
    confirm.mockRestore();
  });

  it("対応した通報では、隠したレビューを戻せる", async () => {
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/reports?status=open": () => ({ status: 200, body: { data: [] } }),
      "GET /admin/reports?status=resolved": () => ({
        status: 200,
        body: {
          data: [
            {
              ...report,
              resolved_at: "2026-12-16T04:00:00.000Z",
              resolution: "hidden",
              review: { ...report.review!, status: "hidden" },
            },
          ],
        },
      }),
      "PATCH /admin/reviews/88": () => ({ status: 200, body: { data: {} } }),
    });
    renderAt("/admin/reports");
    expect(await screen.findByText("対応していない通報はありません。")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "対応した" }));
    await userEvent.click(await screen.findByRole("button", { name: "レビューを戻す" }));
    await waitFor(() => expect(calls.some((c) => c.key === "PATCH /admin/reviews/88")).toBe(true));
  });
});

describe("S-18 運営：ユーザー、作品、設定", () => {
  const page = { total: 2, page: 1, per_page: 50 };
  const users = [
    {
      id: "3",
      email: "mao@stu.example.ac.jp",
      display_name: "まお",
      role: "admin",
      affiliation: "campus",
      email_verified: true,
      project_count: 1,
      review_count: 2,
      last_login_at: null,
      created_at: "2026-12-01T00:00:00.000Z",
    },
    {
      id: "8",
      email: "hana@example.org",
      display_name: "はなこ",
      role: "member",
      affiliation: "pending",
      email_verified: false,
      project_count: 0,
      review_count: 0,
      last_login_at: null,
      created_at: "2026-12-02T00:00:00.000Z",
    },
  ];

  it("承認待ちの人の所属を変え、自分には運営を外すボタンを出さない", async () => {
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/users?page=1": () => ({ status: 200, body: { data: users, meta: page } }),
      "PATCH /admin/users/8": () => ({ status: 200, body: { data: {} } }),
    });
    renderAt("/admin/users");
    const row = (await screen.findByText("hana@example.org（メール未確認）")).closest("li")!;
    await userEvent.selectOptions(within(row).getByRole("combobox"), "campus");
    await waitFor(() => expect(calls.some((c) => c.key === "PATCH /admin/users/8")).toBe(true));
    expect(
      JSON.parse(String(calls.find((c) => c.key === "PATCH /admin/users/8")!.init?.body)),
    ).toEqual({
      affiliation: "campus",
    });
    const meRow = screen.getByText("mao@stu.example.ac.jp").closest("li")!;
    expect(within(meRow).queryByRole("button", { name: /運営から外す/ })).toBeNull();
  });

  it("ユーザーは確かめてから消し、自分には消すボタンを出さない", async () => {
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/users?page=1": () => ({ status: 200, body: { data: users, meta: page } }),
      "DELETE /admin/users/8": () => ({ status: 200, body: { data: { deleted_projects: 0 } } }),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/admin/users");
    const row = (await screen.findByText("hana@example.org（メール未確認）")).closest("li")!;
    const meRow = screen.getByText("mao@stu.example.ac.jp").closest("li")!;
    expect(within(meRow).queryByRole("button", { name: /消す/ })).toBeNull();
    await userEvent.click(within(row).getByRole("button", { name: /消す/ }));
    expect(confirm.mock.calls[0][0]).toContain("退会したユーザー");
    expect(calls.some((c) => c.key === "DELETE /admin/users/8")).toBe(false);
    confirm.mockReturnValue(true);
    await userEvent.click(within(row).getByRole("button", { name: /消す/ }));
    await waitFor(() => expect(calls.some((c) => c.key === "DELETE /admin/users/8")).toBe(true));
    confirm.mockRestore();
  });

  it("作品は確かめてから非公開にする", async () => {
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/projects?page=1": () => ({
        status: 200,
        body: {
          data: [
            {
              id: "12",
              slug: "ofukuro",
              title: "おふくろの味",
              visibility: "public",
              review_count: 2,
              widget_connected: false,
              members: "けん",
              last_activity_at: null,
              created_at: "2026-12-01T00:00:00.000Z",
            },
          ],
          meta: { ...page, total: 1 },
        },
      }),
      "PATCH /admin/projects/12": () => ({ status: 200, body: { data: {} } }),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/admin/projects");
    const button = await screen.findByRole("button", { name: /非公開にする/ });
    await userEvent.click(button);
    expect(calls.some((c) => c.key === "PATCH /admin/projects/12")).toBe(false);
    confirm.mockReturnValue(true);
    await userEvent.click(button);
    await waitFor(() => expect(calls.some((c) => c.key === "PATCH /admin/projects/12")).toBe(true));
    confirm.mockRestore();
  });

  it("作品は確かめてから消す", async () => {
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/projects?page=1": () => ({
        status: 200,
        body: {
          data: [
            {
              id: "12",
              slug: "ofukuro",
              title: "おふくろの味",
              visibility: "public",
              review_count: 2,
              widget_connected: false,
              members: "けん",
              last_activity_at: null,
              created_at: "2026-12-01T00:00:00.000Z",
            },
          ],
          meta: { ...page, total: 1 },
        },
      }),
      "DELETE /admin/projects/12": () => ({ status: 204 }),
    });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt("/admin/projects");
    const button = await screen.findByRole("button", { name: /^消す/ });
    await userEvent.click(button);
    expect(calls.some((c) => c.key === "DELETE /admin/projects/12")).toBe(false);
    confirm.mockReturnValue(true);
    await userEvent.click(button);
    await waitFor(() =>
      expect(calls.some((c) => c.key === "DELETE /admin/projects/12")).toBe(true),
    );
    confirm.mockRestore();
  });

  it("設定は変えたものだけを送り、サーバーの誤りを欄の下に出す", async () => {
    const settings = [
      {
        key: "unlock.mode",
        value: "all_after_one",
        type: "enum",
        label: "解放のしかた",
        options: ["all_after_one", "one_for_one"],
      },
      {
        key: "review.edit_hours",
        value: 24,
        type: "int",
        label: "提出のあと直せる時間（時間）",
        min: 0,
        max: 168,
      },
    ];
    const calls = mockFetch({
      "GET /auth/me": as("admin"),
      "GET /admin/settings": () => ({ status: 200, body: { data: settings } }),
      "PATCH /admin/settings": () => ({
        status: 422,
        body: {
          error: {
            code: "validation_failed",
            message: "入力を確かめてください",
            fields: { "review.edit_hours": "0〜168の整数で入れてください" },
          },
        },
      }),
    });
    renderAt("/admin/settings");
    const hours = await screen.findByLabelText("提出のあと直せる時間（時間）");
    await userEvent.clear(hours);
    await userEvent.type(hours, "999");
    await userEvent.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByText("0〜168の整数で入れてください")).toBeInTheDocument();
    expect(
      JSON.parse(String(calls.find((c) => c.key === "PATCH /admin/settings")!.init?.body)),
    ).toEqual({
      "review.edit_hours": 999,
    });
  });
});
