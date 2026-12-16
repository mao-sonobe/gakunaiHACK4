import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { AppNotification, MyProject, MyReviewSummary } from "../src/api/types";
import { describeNotification } from "../src/features/me/notificationText";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));

const myProject: MyProject = {
  id: "12",
  slug: "ofukuro",
  title: "おふくろの味",
  summary: "",
  deploy_url: "https://ofukuro.example.app",
  thumbnail_url: null,
  tags: [],
  origin: { type: "hackathon", label: null },
  review_count: 3,
  last_activity_at: null,
  widget_connected: false,
  members: [{ id: "3", display_name: "まお" }],
  locked_review_count: 1,
  unread_review_count: 2,
};

const myReviews: MyReviewSummary[] = [
  {
    id: "120",
    project: { slug: "kakeibo", title: "かけいぼ" },
    status: "submitted",
    submitted_at: "2026-12-15T00:00:00Z",
    author_status: "done",
    helpful: true,
  },
  {
    id: "121",
    project: { slug: "tabi", title: "たびのしおり" },
    status: "draft",
    submitted_at: null,
    author_status: "none",
    helpful: false,
  },
];

const notification = (id: string, type: string, read: boolean): AppNotification => ({
  id,
  type,
  payload: { project_slug: "ofukuro", project_title: "おふくろの味" },
  read_at: read ? "2026-12-15T00:00:00Z" : null,
  created_at: "2026-12-15T00:00:00Z",
});

describe("S-12 マイページ", () => {
  it("自分の作品、書いたレビュー、直った作品の数を出し、プロフィールを保存できる", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      "GET /me/projects": () => ({ status: 200, body: { data: [myProject] } }),
      "GET /me/reviews": () => ({ status: 200, body: { data: myReviews } }),
      "PATCH /me": (init) => ({ status: 200, body: { data: { ...sampleUser, ...body(init) } } }),
    });
    renderAt("/mypage");
    const projects = await screen.findByRole("region", { name: "自分の作品" });
    expect(await within(projects).findByText("未読2件")).toBeInTheDocument();
    expect(within(projects).getByText("まだ読めないもの1件")).toBeInTheDocument();

    const reviews = screen.getByRole("region", { name: "自分が書いたレビュー" });
    expect(
      await within(reviews).findByText("あなたのレビューで直った作品：1件"),
    ).toBeInTheDocument();
    expect(within(reviews).getByText("作者の対応：対応した")).toBeInTheDocument();
    expect(within(reviews).getByText("下書き")).toBeInTheDocument();

    const user = userEvent.setup();
    const name = screen.getByLabelText(/表示名/);
    await user.clear(name);
    await user.type(name, "まお2");
    await user.type(screen.getByLabelText(/学年/), "3");
    await user.click(screen.getByRole("button", { name: "保存する" }));
    expect(await screen.findByText("保存しました")).toBeInTheDocument();
    const sent = calls.find((c) => c.key === "PATCH /me");
    expect(body(sent?.init)).toEqual({ display_name: "まお2", grade: 3, bio: "" });
    // ヘッダーの名前も変わる
    expect(
      await screen.findByRole("link", { name: "マイページ（まお2さん）" }),
    ).toBeInTheDocument();
  });
});

describe("S-13 通知", () => {
  it("ヘッダーに未読の数を出し、開くと既読にして移る", async () => {
    let read = false;
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({
        status: 200,
        body: {
          data: [
            notification("1", "review.received", read),
            notification("2", "review.helpful", true),
          ],
          meta: { unread_count: read ? 0 : 1 },
        },
      }),
      "POST /notifications/read": () => {
        read = true;
        return { status: 204 };
      },
      "GET /projects/ofukuro": () => ({
        status: 404,
        body: { error: { code: "not_found", message: "x", fields: {} } },
      }),
    });
    const router = renderAt("/notifications");
    expect(await screen.findByRole("link", { name: /^通知\s*1\s*件の未読$/ })).toBeInTheDocument();
    const item = await screen.findByRole("link", { name: /新しいレビューが届きました/ });
    expect(item).toHaveTextContent("未読：");

    await userEvent.setup().click(item);
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/dashboard"));
    const sent = calls.find((c) => c.key === "POST /notifications/read");
    expect(body(sent?.init)).toEqual({ ids: ["1"] });
    await waitFor(() => expect(screen.queryByText("件の未読")).toBeNull());
  });

  it("すべて既読にする", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({
        status: 200,
        body: {
          data: [notification("1", "update_log.published", false)],
          meta: { unread_count: 1 },
        },
      }),
      "POST /notifications/read": () => ({ status: 204 }),
    });
    renderAt("/notifications");
    await userEvent.setup().click(await screen.findByRole("button", { name: "すべて既読にする" }));
    await waitFor(() => {
      const sent = calls.find((c) => c.key === "POST /notifications/read");
      expect(body(sent?.init)).toEqual({ all: true });
    });
  });

  it("通知の種類ごとに文と開く先を決める。日数はサーバーの値だけを使う", () => {
    const n = notification("1", "project.reminder", false);
    expect(describeNotification(n).text).toContain("最終更新からしばらくたちました");
    expect(describeNotification({ ...n, payload: { ...n.payload, days: 45 } }).text).toContain(
      "45日",
    );
    expect(describeNotification(notification("2", "update_log.published", false)).to).toBe(
      "/projects/ofukuro",
    );
    expect(describeNotification(notification("3", "unknown.type", false)).text).toBe(
      "お知らせがあります",
    );
  });
});
