import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ProjectDetail, Suggestion, UnlockedReview } from "../src/api/types";
import { checkUpdateLogInput } from "../src/pages/update-log-form/UpdateLogFormPage";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));

const noConnections = () => ({ status: 200, body: { data: [] } });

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
  widget_connected: false,
  members: [{ id: "3", display_name: "まお" }],
  description: null,
  repo_url: "https://github.com/example/ofukuro",
  visibility: "public",
  my_role: "owner",
};

const review = (
  id: string,
  one_fix: string,
  author_status: UnlockedReview["author_status"],
): UnlockedReview => ({
  id,
  locked: false,
  reviewer: { id: "5", display_name: "けん" },
  submitted_at: "2026-12-12T03:00:00.000Z",
  one_fix,
  stuck_point: null,
  good_point: null,
  free_text: null,
  category: null,
  device_type: "pc",
  pins: [],
  helpful: false,
  author_status,
  behavior: null,
});

const done: Suggestion = {
  id: "45",
  status: "done",
  created_at: "2026-12-16T00:00:00Z",
  review_count: 2,
  file_count: 5,
  repo_read: true,
  failure_reason: null,
  overall: "登録まわりの分かりにくさが目立ちます",
  items: [
    {
      id: "7",
      rank: 1,
      title: "登録のあとに完了メッセージを出す",
      rationale: "2人が登録できたか分からなかったと書いています",
      evidence_review_ids: ["88"],
      evidence_behavior: null,
      consistency: "not_reached",
      consistency_note: null,
      related_files: ["src/pages/Register.tsx"],
      steps: ["登録の処理のあとに表示を足す"],
      prompt: "Register.tsx で登録が終わったら…",
      effort: "S",
      decision: null,
    },
  ],
};

const conn = (id: string, name: string) => ({
  id,
  name,
  host: "",
  last_used_at: null,
  created_at: "",
});
const improveRoutes = (over: Record<string, () => { status: number; body?: unknown }> = {}) => ({
  "GET /auth/me": loggedIn,
  "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
  "GET /projects/ofukuro/reviews": () => ({
    status: 200,
    body: { data: [review("88", "登録のあと何も出ない", "none")] },
  }),
  "GET /projects/ofukuro/suggestions": () => ({
    status: 200,
    body: { data: [], meta: { remaining_today: 3, limit_reason: null, server_ai: false } },
  }),
  "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
  "GET /projects/ofukuro/update-log-drafts": () => ({ status: 200, body: { data: [] } }),
  "GET /me/mcp-connections": noConnections,
  ...over,
});

describe("S-08 改善タブ：改善提案を作る（つないだ自分のAI）", () => {
  it("まだつないでいなければ、ボタンの代わりにつなぐ手順を出す", async () => {
    mockFetch(improveRoutes());
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    expect(await screen.findByText("読めるレビュー1件をもとに考えます。")).toBeInTheDocument();
    expect(
      await screen.findByText(/チャットに長いデータを貼る必要はありません/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /改善提案を作る/ })).not.toBeInTheDocument();
    // チームのキーがないときは、サイトのAIで作る仕組みを出さない
    expect(screen.queryByText(/サイトのAIで作る/)).not.toBeInTheDocument();
  });

  it("選んだAIで、頼む文をコピーしてそのAIのチャットを開く", async () => {
    mockFetch(
      improveRoutes({
        "GET /me/mcp-connections": () => ({
          status: 200,
          body: { data: [conn("1", "Claude"), conn("2", "ChatGPT")] },
        }),
      }),
    );
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    const group = await screen.findByRole("group", { name: "使うAI" });
    expect(
      screen.getByText(/＋から「学内フィードバック：改善提案を作る」を選ぶだけ/),
    ).toBeInTheDocument();
    await user.click(within(group).getByRole("button", { name: "ChatGPT" }));
    await user.click(screen.getByRole("button", { name: "改善提案を作る（ChatGPT）↗" }));
    expect(await navigator.clipboard.readText()).toContain("作品「ofukuro」");
    expect(open).toHaveBeenCalledWith("https://chatgpt.com/", "_blank", "noopener,noreferrer");
    open.mockRestore();
  });

  it("読めるレビューがないときは、改善提案を作れない", async () => {
    mockFetch(
      improveRoutes({
        "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data: [] } }),
        "GET /me/mcp-connections": () => ({ status: 200, body: { data: [conn("1", "Claude")] } }),
      }),
    );
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    const button = await screen.findByRole("button", { name: "改善提案を作る（Claude）↗" });
    await waitFor(() => expect(button).toBeDisabled());
  });

  it("AIが書いた下書きを出し、確かめて公開する画面へつなぐ", async () => {
    mockFetch(
      improveRoutes({
        "GET /projects/ofukuro/update-log-drafts": () => ({
          status: 200,
          body: {
            data: [
              {
                id: "7",
                title: "登録後に完了メッセージを出した",
                body: "直したところ",
                change_url: null,
                review_ids: ["88"],
                client_name: "Claude",
                created_at: "2026-12-18T03:00:00.000Z",
              },
            ],
          },
        }),
        "GET /projects/ofukuro/suggestions": () => ({
          status: 200,
          body: { data: [], meta: { remaining_today: 3, limit_reason: null, server_ai: true } },
        }),
      }),
    );
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    expect(await screen.findByText("登録後に完了メッセージを出した")).toBeInTheDocument();
    expect(screen.getByText(/Claudeが書きました/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "確かめて公開する" })).toHaveAttribute(
      "href",
      "/projects/ofukuro/update-logs/new?draft=7",
    );
    expect(screen.getByRole("button", { name: "消す" })).toBeInTheDocument();
    // チームのキーがあるときだけ、サイトのAIで作る仕組みを出す
    expect(screen.getByText("サイトのAIで作る（チームのキーを使う）")).toBeInTheDocument();
  });
});

describe("S-11 AI改善提案", () => {
  it("作成中は取り直し続け、できたら候補を出す", async () => {
    let n = 0;
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /suggestions/45": () => {
        n += 1;
        return {
          status: 200,
          body: { data: n === 1 ? { ...done, status: "running", items: [] } : done },
        };
      },
      "PATCH /suggestion-items/7": (init) => ({
        status: 200,
        body: { data: { ...done.items[0], decision: body(init).decision } },
      }),
    });
    renderAt("/projects/ofukuro/suggestions/45");
    expect(await screen.findByText(/レビュー2件、ファイル5個を読んでいます/)).toBeInTheDocument();
    expect(
      await screen.findByRole(
        "heading",
        { name: /登録のあとに完了メッセージを出す/ },
        { timeout: 4500 },
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/指摘した人はこの画面まで進んでいません/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "src/pages/Register.tsx" })).toHaveAttribute(
      "href",
      "https://github.com/example/ofukuro/blob/HEAD/src/pages/Register.tsx",
    );
    expect(
      screen.getByText("提案は参考です。直す内容は自分で確かめてから決めてください。"),
    ).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole("button", { name: "採用する" }));
    expect(await screen.findByText("採用しました")).toBeInTheDocument();
  }, 10000);

  it("失敗したときは、レビューは読めることを伝える", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /suggestions/45": () => ({
        status: 200,
        body: { data: { ...done, status: "failed", failure_reason: "ai_unavailable", items: [] } },
      }),
    });
    renderAt("/projects/ofukuro/suggestions/45");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("AIのサービスにつながりませんでした");
    expect(alert).toHaveTextContent("届いたレビューはそのまま読めます");
  });
});

describe("S-10 更新ログ", () => {
  it("送る前にタイトルとURLの形を確かめる", () => {
    expect(
      checkUpdateLogInput({ title: " ", body: "", change_url: "http://x", review_ids: [] }),
    ).toEqual({
      title: "タイトルを入力してください",
      body: "本文を入力してください",
      change_url: "https://で始まるURLを入力してください",
    });
  });

  it("対応したレビューを選んで投稿すると、通知した人数を出す", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: {
          data: [
            review("88", "登録のあと何も出ない", "planned"),
            review("89", "すでに直したもの", "done"),
            {
              id: "91",
              locked: true,
              submitted_at: "2026-12-13T08:00:00.000Z",
              size: "short",
              pin_count: 0,
            },
          ],
        },
      }),
      "POST /projects/ofukuro/update-logs": () => ({
        status: 201,
        body: { data: { id: "1", notified_reviewers: 1 } },
      }),
    });
    renderAt("/projects/ofukuro/update-logs/new");
    const user = userEvent.setup();
    const box = await screen.findByRole("checkbox", { name: /登録のあと何も出ない/ });
    // 対応済みのレビューと読めないレビューは選べない
    expect(screen.queryByRole("checkbox", { name: /すでに直したもの/ })).toBeNull();
    expect(screen.getAllByRole("checkbox")).toHaveLength(1);

    await user.type(screen.getByLabelText(/タイトル/), "完了メッセージを出すようにした");
    await user.type(screen.getByLabelText(/^本文/), "登録のあとに表示を足しました");
    await user.click(box);
    await user.click(screen.getByRole("button", { name: "投稿する" }));
    expect(await screen.findByText("1人のレビュアーに通知しました。")).toBeInTheDocument();
    await waitFor(() => {
      const sent = calls.find((c) => c.key === "POST /projects/ofukuro/update-logs");
      expect(body(sent?.init)).toEqual({
        title: "完了メッセージを出すようにした",
        body: "登録のあとに表示を足しました",
        change_url: "",
        review_ids: ["88"],
      });
    });
  });
});
