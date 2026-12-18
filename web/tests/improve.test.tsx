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

/** 画面 /register に付箋が2枚あるレビュー */
const pinned = (): UnlockedReview => ({
  ...review("88", "登録のあと何も出ない", "none"),
  pins: ["301", "302"].map((id, i) => ({
    id,
    page_path: "/register",
    comment: i === 0 ? "登録ボタンを押しても何も出ない" : "入力欄が小さい",
    screenshot_url: null,
    page_x: 0,
    page_y: 0,
    viewport_w: 0,
    viewport_h: 0,
    fixed: false,
  })),
});
/** 付箋のないレビュー（画面を選ばずに書かれた声） */
const plain = review("90", "全体に文字が小さい", "none");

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
  "GET /projects/ofukuro/reviews": () => ({ status: 200, body: { data: [pinned(), plain] } }),
  "GET /projects/ofukuro/update-log-drafts": () => ({ status: 200, body: { data: [] } }),
  "GET /projects/ofukuro/improvement-chats": () => ({ status: 200, body: { data: [] } }),
  "GET /me/mcp-connections": noConnections,
  ...over,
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

const openNote = async (user: ReturnType<typeof userEvent.setup>, name: RegExp) => {
  await user.click(await screen.findByRole("button", { name }));
  return screen.getByRole("region", { name: /登録ボタンを押しても何も出ない|全体に文字が小さい/ });
};

describe("S-08 付箋ごとにAIと直す", () => {
  it("タブはレビューとデータの2つで、前の改善タブの中身は出さない", async () => {
    mockFetch(improveRoutes());
    renderAt("/projects/ofukuro/dashboard?tab=improve");
    const tabs = await screen.findByRole("tablist", { name: "ダッシュボード" });
    expect(
      within(tabs)
        .getAllByRole("tab")
        .map((t) => t.textContent),
    ).toEqual(["レビュー", "データ"]);
    // 同じ画面の付箋も、まとめずに1枚ずつ出す
    expect(await screen.findAllByRole("button", { name: /^\/register：/ })).toHaveLength(2);
    expect(screen.queryByRole("heading", { name: "改善提案を作る" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "更新ログ" })).toBeNull();
  });

  it("AIをつないでいなければ、付箋1枚に1つの「AIとつなぐ」で右上の窓を開く", async () => {
    mockFetch(improveRoutes());
    const onOpen = vi.fn();
    window.addEventListener("open-ai-menu", onOpen);
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard");
    const note = await openNote(user, /^\/register：登録ボタンを押しても何も出ないを開く$/);
    const buttons = await within(note).findAllByRole("button", { name: "AIとつなぐ" });
    expect(buttons).toHaveLength(1);
    expect(within(note).getByRole("button", { name: "直した" })).toBeInTheDocument();
    await user.click(buttons[0]);
    expect(onOpen).toHaveBeenCalledTimes(1);
    window.removeEventListener("open-ai-menu", onOpen);
  });

  it("つないでいれば、その付箋のIDを入れた頼む文でAIを開く", async () => {
    mockFetch(
      improveRoutes({
        "GET /me/mcp-connections": () => ({ status: 200, body: { data: [conn("1", "Claude")] } }),
      }),
    );
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard");
    const note = await openNote(user, /^\/register：登録ボタンを押しても何も出ないを開く$/);
    await user.click(await within(note).findByRole("button", { name: "AI改善提案（Claude）↗" }));
    const url = String(open.mock.calls[0][0]);
    expect(url.startsWith("https://claude.ai/new?q=")).toBe(true);
    const prompt = decodeURIComponent(url.slice("https://claude.ai/new?q=".length));
    expect(prompt).toContain("付箋 301（画面 /register）");
    expect(prompt).toContain("pin_id は 301");
    expect(prompt).not.toContain("302");
    expect(prompt).toContain("save_improvement_chat");
    // 付箋のコメント（ほかの人の文）はURLに入れない
    expect(prompt).not.toContain("登録ボタンを押しても何も出ない");
    expect(within(note).getByRole("status")).toHaveTextContent("Claudeを開きました");
    open.mockRestore();
  });

  it("2つ以上つないでいれば、AIごとにボタンを並べ、押したAIで開く", async () => {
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
    renderAt("/projects/ofukuro/dashboard");
    const note = await openNote(user, /^\/register：登録ボタンを押しても何も出ないを開く$/);
    expect(
      (await within(note).findAllByRole("button", { name: /^AI改善提案/ })).map(
        (b) => b.textContent,
      ),
    ).toEqual(["AI改善提案（Claude）↗", "AI改善提案（ChatGPT）↗"]);
    expect(within(note).getByRole("button", { name: "ほかのAIとつなぐ" })).toBeInTheDocument();
    await user.click(within(note).getByRole("button", { name: "AI改善提案（ChatGPT）↗" }));
    expect(String(open.mock.calls[0][0]).startsWith("https://chatgpt.com/?q=")).toBe(true);
    expect(within(note).getByRole("status")).toHaveTextContent("ChatGPTを開きました");
    open.mockRestore();
  });

  it("全部のAIをつないでいれば、ほかのAIとつなぐは出さない", async () => {
    mockFetch(
      improveRoutes({
        "GET /me/mcp-connections": () => ({
          status: 200,
          body: { data: [conn("1", "Claude"), conn("2", "ChatGPT"), conn("3", "Gemini")] },
        }),
      }),
    );
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard");
    const note = await openNote(user, /^\/register：登録ボタンを押しても何も出ないを開く$/);
    expect(await within(note).findAllByRole("button", { name: /^AI改善提案/ })).toHaveLength(3);
    expect(within(note).queryByRole("button", { name: "ほかのAIとつなぐ" })).toBeNull();
  });

  it("付箋のない声にもボタンを出し、レビューのIDで頼む", async () => {
    mockFetch(
      improveRoutes({
        "GET /me/mcp-connections": () => ({ status: 200, body: { data: [conn("1", "ChatGPT")] } }),
      }),
    );
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard");
    const note = await openNote(user, /^画面を選ばずに書かれた声：.*を開く$/);
    await user.click(await within(note).findByRole("button", { name: "AI改善提案（ChatGPT）↗" }));
    const prompt = decodeURIComponent(String(open.mock.calls[0][0]).split("?q=")[1]);
    expect(prompt).toContain("レビュー 90（付箋のない声）");
    expect(prompt).toContain("review_id は 90");
    open.mockRestore();
  });

  it("その付箋の下書きと、AIとの会話を付箋の中に出す", async () => {
    const calls = mockFetch(
      improveRoutes({
        "GET /projects/ofukuro/update-log-drafts": () => ({
          status: 200,
          body: {
            data: [
              {
                id: "5",
                title: "完了の表示を出した",
                body: "b",
                change_url: null,
                review_ids: [],
                pin_ids: ["301"],
                client_name: "Claude",
                created_at: "2026-12-16T00:00:00Z",
              },
              {
                id: "6",
                title: "ほかの付箋の下書き",
                body: "b",
                change_url: null,
                review_ids: [],
                pin_ids: ["302"],
                client_name: "Claude",
                created_at: "2026-12-16T00:00:00Z",
              },
            ],
          },
        }),
        "GET /projects/ofukuro/improvement-chats": () => ({
          status: 200,
          body: {
            data: [
              {
                id: "7",
                pin_id: "301",
                review_id: null,
                client_name: "Claude",
                created_at: "2026-12-16T00:00:00Z",
                updated_at: "2026-12-16T00:10:00Z",
                messages: [
                  { role: "user", text: "この付箋を直したい", created_at: "2026-12-16T00:00:00Z" },
                  {
                    role: "assistant",
                    text: "<b>案1</b>：完了の表示を出しましょう",
                    created_at: "2026-12-16T00:01:00Z",
                  },
                ],
              },
              {
                id: "8",
                pin_id: "302",
                review_id: null,
                client_name: null,
                created_at: "2026-12-16T00:00:00Z",
                updated_at: "2026-12-16T00:00:00Z",
                messages: [],
              },
            ],
          },
        }),
        "DELETE /improvement-chats/7": () => ({ status: 204 }),
      }),
    );
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/dashboard");
    const note = await openNote(user, /^\/register：登録ボタンを押しても何も出ないを開く$/);
    expect(await within(note).findByText("完了の表示を出した")).toBeInTheDocument();
    expect(within(note).queryByText("ほかの付箋の下書き")).toBeNull();
    expect(within(note).getByRole("link", { name: "確かめて公開する" })).toHaveAttribute(
      "href",
      "/projects/ofukuro/update-logs/new?draft=5",
    );
    await user.click(within(note).getByText("AIとの会話（1件）"));
    const chat = within(note).getByRole("region", { name: "Claudeとの会話" });
    expect(within(chat).getByText("<b>案1</b>：完了の表示を出しましょう")).toBeInTheDocument();
    await user.click(within(chat).getByRole("button", { name: "消す" }));
    await waitFor(() => expect(calls.map((c) => c.key)).toContain("DELETE /improvement-chats/7"));
  });

  it("下書きから公開すると、もとにした付箋も送る", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /projects/ofukuro/reviews": () => ({
        status: 200,
        body: { data: [review("88", "登録のあと何も出ない", "none")] },
      }),
      "GET /projects/ofukuro/update-log-drafts": () => ({
        status: 200,
        body: {
          data: [
            {
              id: "5",
              title: "完了の表示を出した",
              body: "登録のあとに表示を足しました",
              change_url: null,
              review_ids: [],
              pin_ids: ["301"],
              client_name: "Claude",
              created_at: "2026-12-16T00:00:00Z",
            },
          ],
        },
      }),
      "POST /projects/ofukuro/update-logs": () => ({
        status: 201,
        body: { data: { id: "1", notified_reviewers: 1 } },
      }),
    });
    const user = userEvent.setup();
    renderAt("/projects/ofukuro/update-logs/new?draft=5");
    expect(await screen.findByText(/もとにした付箋1枚は「直した」になり/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "投稿する" }));
    await waitFor(() => {
      const sent = calls.find((c) => c.key === "POST /projects/ofukuro/update-logs");
      expect(body(sent?.init)).toMatchObject({ pin_ids: ["301"], draft_id: "5" });
    });
  });
});
