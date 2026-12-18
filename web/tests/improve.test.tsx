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

describe("S-08 改善タブ", () => {
  it("改善提案を作ると、その提案のページへ移る", async () => {
    let created = false;
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/suggestions": () => ({
        status: 200,
        body: { data: created ? [done] : [], meta: { remaining_today: created ? 2 : 3 } },
      }),
      "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
      "GET /me/mcp-connections": noConnections,
      "POST /projects/ofukuro/suggestions": () => {
        created = true;
        return { status: 202, body: { data: { id: "45", status: "queued" } } };
      },
      "GET /suggestions/45": () => ({ status: 200, body: { data: done } }),
    });
    const router = renderAt("/projects/ofukuro/dashboard?tab=improve");
    expect(await screen.findByText("今日はあと3回作れます")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "改善" })).toHaveAttribute("aria-selected", "true");
    await userEvent.setup().click(screen.getByRole("button", { name: "改善提案を作る" }));
    expect(await screen.findByRole("heading", { name: "AI改善提案" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/projects/ofukuro/suggestions/45");
    expect(calls.filter((c) => c.key === "POST /projects/ofukuro/suggestions")).toHaveLength(1);
  });

  it("改善提案に入るのは読めるレビューだけで、その件数を出す", async () => {
    const locked = {
      id: "91",
      locked: true as const,
      submitted_at: "2026-12-13T08:00:00.000Z",
      size: "long" as const,
      pin_count: 0,
    };
    const data: unknown[] = [
      review("88", "登録のあと何も出ない", "none"),
      locked,
      { ...locked, id: "92" },
    ];
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data } }),
      "GET /projects/ofukuro/suggestions": () => ({
        status: 200,
        body: { data: [], meta: { remaining_today: 3 } },
      }),
      "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
    });
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    expect(
      await screen.findByText("読めるレビュー1件をもとに作ります。まだ読めない2件は入りません。"),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "改善提案を作る" })).toBeEnabled();
  });

  it("読めるレビューがないときは、改善提案を作れない", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: {
          data: [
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
      "GET /projects/ofukuro/suggestions": () => ({
        status: 200,
        body: { data: [], meta: { remaining_today: 3 } },
      }),
      "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
    });
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    expect(
      await screen.findByText(/読めるレビューがまだないので、改善提案は作れません/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "改善提案を作る" })).toBeDisabled();
  });

  it("月の上限に達したら、理由を出してボタンを押せなくする", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/suggestions": () => ({
        status: 200,
        body: { data: [done], meta: { remaining_today: 0, limit_reason: "monthly" } },
      }),
      "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
      "GET /me/mcp-connections": noConnections,
    });
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    expect(await screen.findByText("今月はAIの利用上限に達しました")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "改善提案を作る" })).toBeDisabled();
    expect(screen.getByText(/候補1件/)).toBeInTheDocument();
  });

  it("改善提案のAPIがまだないときは、準備中と出してボタンを止める", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/suggestions": () => ({
        status: 404,
        body: { error: { code: "not_found", message: "見つかりません", fields: {} } },
      }),
      "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
      "GET /me/mcp-connections": noConnections,
    });
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    expect(await screen.findByText(/AI改善提案は準備中です/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "改善提案を作る" })).toBeDisabled();
  });

  it("自分のClaudeとつなぐ手順を出し、許可して戻ったら、貼る文だけにする", async () => {
    let connected = false;
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/suggestions": () => ({
        status: 200,
        body: { data: [], meta: { remaining_today: 0, limit_reason: "daily" } },
      }),
      "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
      "GET /me/mcp-connections": () => ({
        status: 200,
        body: {
          data: connected
            ? [
                {
                  id: "1",
                  name: "Claude Code",
                  host: "localhost",
                  last_used_at: null,
                  created_at: "",
                },
              ]
            : [],
        },
      }),
    });
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    // つなぐ手順は、AIを選ぶと出る
    await user.click(await screen.findByRole("button", { name: "Claude" }));
    expect(screen.getByText(/^claude mcp add --transport http/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "文をコピー" }));
    expect(await screen.findByText("コピーしました")).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toContain("作品「ofukuro」");

    connected = true;
    window.dispatchEvent(new Event("visibilitychange"));
    expect(await screen.findByText(/つながっています（Claude Code）/)).toBeInTheDocument();
    expect(screen.queryByText(/^claude mcp add/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "文をコピー" })).toBeInTheDocument();
  });
});

describe("S-08 改善タブ：つないだAIを選ぶ", () => {
  it("2つ以上つないでいれば使うAIを選べ、選んだAIの呼び出し方と開くボタンを出す", async () => {
    const c = (id: string, name: string) => ({
      id,
      name,
      host: "",
      last_used_at: null,
      created_at: "",
    });
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: project } }),
      "GET /projects/ofukuro/suggestions": () => ({
        status: 200,
        body: { data: [], meta: { remaining_today: 0, limit_reason: "daily" } },
      }),
      "GET /projects/ofukuro/update-logs": () => ({ status: 200, body: { data: [] } }),
      "GET /me/mcp-connections": () => ({
        status: 200,
        body: { data: [c("1", "Claude"), c("2", "ChatGPT")] },
      }),
    });
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard?tab=improve");

    const group = await screen.findByRole("group", { name: "使うAI" });
    expect(within(group).getByRole("button", { name: "Claude" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("heading", { name: "次の文をClaudeに貼る" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Claudeを開く" })).toHaveAttribute(
      "href",
      "https://claude.ai/new",
    );

    await user.click(within(group).getByRole("button", { name: "ChatGPT" }));
    expect(screen.getByRole("heading", { name: "次の文をChatGPTに貼る" })).toBeInTheDocument();
    expect(screen.getByText(/＠を打ち、作ったプラグインを選んで/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ChatGPTを開く" })).toHaveAttribute(
      "href",
      "https://chatgpt.com/",
    );
    await user.click(screen.getByRole("button", { name: "文をコピー" }));
    expect(await navigator.clipboard.readText()).toContain(
      "学内フィードバック（gakunai-feedback）",
    );

    const opened = vi.fn();
    window.addEventListener("open-ai-menu", opened);
    await user.click(screen.getByRole("button", { name: "つながりを見る" }));
    expect(opened).toHaveBeenCalled();
    window.removeEventListener("open-ai-menu", opened);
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
      "GET /projects/ofukuro/update-log-drafts": () => ({ status: 200, body: { data: [] } }),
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

  it("自分のAIが作った下書きを出し、URLで開いた下書きを入れて、投稿のときに下書きのIDを送る", async () => {
    let drafts = [
      {
        id: "5",
        title: "完了の表示を足した",
        body: "## 直したところ\n\n登録のあとに表示を足した\n\n## 工夫したこと、考えたこと\n\n押したことが分かるように",
        change_url: "https://github.com/example/ofukuro/pull/3",
        review_ids: ["88"],
        source: "Claude",
        created_at: "2026-12-17T08:00:00.000Z",
      },
      {
        id: "6",
        title: "古い下書き",
        body: "前に作ったもの",
        change_url: null,
        review_ids: [],
        source: "ChatGPT",
        created_at: "2026-12-16T08:00:00.000Z",
      },
    ];
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: { data: [review("88", "登録のあと何も出ない", "planned")] },
      }),
      "GET /projects/ofukuro/update-log-drafts": () => ({ status: 200, body: { data: drafts } }),
      "DELETE /projects/ofukuro/update-log-drafts/6": () => {
        drafts = drafts.filter((d) => d.id !== "6");
        return { status: 204 };
      },
      "POST /projects/ofukuro/update-logs": () => ({
        status: 201,
        body: { data: { id: "1", notified_reviewers: 1 } },
      }),
    });
    renderAt("/projects/ofukuro/update-logs/new?draft=5");
    const user = userEvent.setup();

    const list = await screen.findByRole("region", { name: "AIが作った下書き" });
    expect(list).toHaveTextContent("Claudeから");
    await waitFor(() =>
      expect(screen.getByLabelText(/タイトル/)).toHaveValue("完了の表示を足した"),
    );
    expect(screen.getByLabelText(/^本文/)).toHaveValue(drafts[0].body);
    expect(await screen.findByRole("checkbox", { name: /登録のあと何も出ない/ })).toBeChecked();

    await user.click(screen.getByRole("button", { name: "「古い下書き」の下書きを消す" }));
    await waitFor(() => expect(list).not.toHaveTextContent("古い下書き"));

    await user.click(screen.getByRole("button", { name: "投稿する" }));
    await waitFor(() => {
      const sent = calls.find((c) => c.key === "POST /projects/ofukuro/update-logs");
      expect(body(sent?.init)).toMatchObject({
        title: "完了の表示を足した",
        review_ids: ["88"],
        draft_id: "5",
      });
    });
  });
});
