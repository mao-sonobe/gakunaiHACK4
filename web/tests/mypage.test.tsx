import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { AppNotification, MyReviewSummary, MyUnlockStatus } from "../src/api/types";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));

const unlock: MyUnlockStatus[] = [
  {
    project_slug: "ofukuro",
    project_title: "おふくろの味",
    mode: "one_for_one",
    locked_count: 1,
    available_credits: 0,
    next_action: "他の作品に1件レビューを書くと、もう1件読めます",
  },
  {
    project_slug: "memo",
    project_title: "メモ帳",
    mode: "one_for_one",
    locked_count: 0,
    available_credits: 0,
    next_action: null,
  },
];

const myReviews: MyReviewSummary[] = [
  {
    id: "120",
    project: { slug: "kakeibo", title: "かけいぼ" },
    status: "submitted",
    submitted_at: "2026-12-15T00:00:00Z",
    author_status: "done",
    helpful_count: 1,
    led_to_update: true,
  },
  {
    id: "121",
    project: { slug: "tabi", title: "たびのしおり" },
    status: "draft",
    submitted_at: null,
    author_status: "none",
    helpful_count: 0,
    led_to_update: false,
  },
];

const notification = (id: string, type: string, read: boolean, link: string): AppNotification => ({
  id,
  type,
  text: `通知${id}の文`,
  link,
  read,
  created_at: "2026-12-15T00:00:00Z",
});

describe("S-12 マイページ", () => {
  it("作品ごとの解放状況と、書いたレビューと、その成果を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      "GET /me/unlock-status": () => ({ status: 200, body: { data: unlock } }),
      "GET /me/reviews": () => ({
        status: 200,
        body: {
          data: myReviews,
          meta: { written: 1, helpful: 1, led_to_update: 1, improved_projects: 1 },
        },
      }),
    });
    renderAt("/mypage");
    const projects = await screen.findByRole("region", { name: "自分の作品" });
    expect(
      await within(projects).findByText(/まだ読めないレビュー1件。他の作品に1件/),
    ).toBeInTheDocument();
    expect(within(projects).getByText("届いたレビューはすべて読めます")).toBeInTheDocument();
    expect(within(projects).getByRole("link", { name: "おふくろの味" })).toHaveAttribute(
      "href",
      "/projects/ofukuro/dashboard",
    );
    // 作品の並びの最後に、点線の枠の「作品を追加」を置く
    const add = within(projects).getByRole("link", { name: "作品を追加" });
    expect(add).toHaveAttribute("href", "/projects/new");
    const items = within(projects).getAllByRole("listitem");
    expect(items[items.length - 1]).toContainElement(add);

    const reviews = screen.getByRole("region", { name: "自分が書いたレビュー" });
    expect(
      (await within(reviews).findByText("あなたのレビューで直った作品")).nextElementSibling,
    ).toHaveTextContent("1件");
    expect(within(reviews).getByText("作者の対応：対応した")).toBeInTheDocument();
    expect(within(reviews).getByText("更新につながった")).toBeInTheDocument();
    expect(within(reviews).getByText("下書き")).toBeInTheDocument();
  });
});

describe("S-12 マイページ：作品がまだないとき", () => {
  it("作品を追加の枠だけを出し、まだ作品がないことを添える", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      "GET /me/unlock-status": () => ({ status: 200, body: { data: [] } }),
      "GET /me/reviews": () => ({
        status: 200,
        body: {
          data: [],
          meta: { written: 0, helpful: 0, led_to_update: 0, improved_projects: 0 },
        },
      }),
    });
    renderAt("/mypage");
    const projects = await screen.findByRole("region", { name: "自分の作品" });
    const add = await within(projects).findByRole("link", { name: /作品を追加/ });
    expect(add).toHaveAttribute("href", "/projects/new");
    expect(add).toHaveTextContent("まだ作品がありません");
    expect(within(projects).getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("S-13 通知", () => {
  it("ヘッダーに未読の数を出し、開くと既読にしてサーバーの指す先へ移る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({
        status: 200,
        body: {
          data: [
            notification("1", "review.received", false, "/projects/ofukuro/dashboard?tab=reviews"),
            notification("2", "review.helpful", true, "/projects/kakeibo"),
          ],
          meta: { unread_count: 1 },
        },
      }),
      "POST /notifications/read": () => ({ status: 200, body: { data: { unread_count: 0 } } }),
      "GET /projects/ofukuro": () => ({
        status: 404,
        body: { error: { code: "not_found", message: "x", fields: {} } },
      }),
    });
    const router = renderAt("/notifications");
    expect(await screen.findByRole("button", { name: "通知（未読1件）" })).toBeInTheDocument();
    const item = await screen.findByRole("link", { name: /通知1の文/ });
    expect(item).toHaveTextContent("未読：");

    await userEvent.setup().click(item);
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/dashboard"));
    expect(router.state.location.search).toBe("?tab=reviews");
    const sent = calls.find((c) => c.key === "POST /notifications/read");
    expect(body(sent?.init)).toEqual({ ids: ["1"] });
    // 既読にした返事の未読数で、ヘッダーの数が消える
    await waitFor(() => expect(screen.getByRole("button", { name: "通知" })).toBeInTheDocument());
  });

  it("すべて既読にするときは、ids を送らない", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({
        status: 200,
        body: {
          data: [notification("1", "update_log.published", false, "/projects/ofukuro")],
          meta: { unread_count: 1 },
        },
      }),
      "POST /notifications/read": () => ({ status: 200, body: { data: { unread_count: 0 } } }),
    });
    renderAt("/notifications");
    await userEvent.setup().click(await screen.findByRole("button", { name: "すべて既読にする" }));
    await waitFor(() => {
      const sent = calls.find((c) => c.key === "POST /notifications/read");
      expect(body(sent?.init)).toEqual({});
    });
    expect(await screen.findByRole("link", { name: /通知1の文/ })).not.toHaveTextContent("未読：");
  });
});
