import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MyUnlockStatus } from "../src/api/types";
import type { InvitePreview, PendingInvite, TeamProject } from "../src/features/me/useTeam";
import { guestMe, mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t" } } });
const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));

const unlock: MyUnlockStatus[] = [
  {
    project_slug: "ofukuro",
    project_title: "おふくろの味",
    mode: "all_after_one",
    locked_count: 0,
    available_credits: 0,
    next_action: null,
  },
];

const team = (myRole: "owner" | "member"): TeamProject => ({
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
  members: [
    { id: "3", display_name: "まお", role: myRole === "owner" ? "owner" : "member" },
    { id: "4", display_name: "けん", role: myRole === "owner" ? "member" : "owner" },
  ],
  description: null,
  repo_url: null,
  visibility: "public",
  my_role: myRole,
});

const pending: PendingInvite[] = [
  {
    id: "5",
    email: "hanako@stu.example.ac.jp",
    invited_by: { id: "3", display_name: "まお" },
    expires_at: "2026-12-25T03:00:00.000Z",
  },
];

const mypageBase = {
  "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
  "GET /me/unlock-status": () => ({ status: 200, body: { data: unlock } }),
  "GET /me/reviews": () => ({ status: 200, body: { data: [], meta: { written: 0 } } }),
};

afterEach(() => {
  vi.restoreAllMocks();
});

async function openTeam() {
  const projects = await screen.findByRole("region", { name: "自分の作品" });
  await userEvent.click(await within(projects).findByRole("button", { name: "チーム" }));
  return screen.findByRole("region", { name: "おふくろの味のチーム" });
}

describe("S-12 マイページの「チーム」", () => {
  it("ownerはメンバーと招待中を見て、残りの人数まで招待し、外したり取り消したりできる", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      ...mypageBase,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: team("owner") } }),
      "GET /projects/ofukuro/invites": () => ({
        status: 200,
        body: { data: pending, meta: { max_members: 6 } },
      }),
      "POST /projects/ofukuro/invites": (init) => ({
        status: 201,
        body: {
          data: { id: "6", email: body(init).email, expires_at: "2099-01-01T00:00:00.000Z" },
        },
      }),
      "DELETE /projects/ofukuro/invites/5": () => ({ status: 204 }),
      "DELETE /projects/ofukuro/members/4": () => ({ status: 204 }),
    });
    renderAt("/mypage");
    const panel = await openTeam();

    expect(await within(panel).findByText("けん")).toBeInTheDocument();
    expect(within(panel).getByText("owner")).toBeInTheDocument();
    // 自分には「外す」を出さない
    expect(within(panel).getAllByRole("button", { name: "外す" })).toHaveLength(1);
    expect(await within(panel).findByText("hanako@stu.example.ac.jp")).toBeInTheDocument();
    expect(within(panel).getByText("12月25日まで")).toBeInTheDocument();
    // 6人からメンバー2人と招待中1人を引く
    expect(within(panel).getByText("あと3人招待できます")).toBeInTheDocument();

    await userEvent.type(
      within(panel).getByLabelText(/招待する人のメールアドレス/),
      "taro@stu.example.ac.jp",
    );
    await userEvent.click(within(panel).getByRole("button", { name: "招待する" }));
    expect(await within(panel).findByRole("status")).toHaveTextContent(
      /taro@stu\.example\.ac\.jpに招待を送りました。\d+日間使えます/,
    );
    expect(body(calls.find((c) => c.key === "POST /projects/ofukuro/invites")?.init)).toEqual({
      email: "taro@stu.example.ac.jp",
    });

    await userEvent.click(within(panel).getByRole("button", { name: "取り消す" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "hanako@stu.example.ac.jpへの招待を取り消しますか？",
    );
    await userEvent.click(within(panel).getByRole("button", { name: "外す" }));
    expect(window.confirm).toHaveBeenCalledWith("けんさんをチームから外しますか？");
    await waitFor(() => {
      const keys = calls.map((c) => c.key);
      expect(keys).toContain("DELETE /projects/ofukuro/invites/5");
      expect(keys).toContain("DELETE /projects/ofukuro/members/4");
    });
  });

  it("上限に達していたら招待の入力欄を出さず、送りすぎのときは明日送るよう伝える", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      ...mypageBase,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: team("owner") } }),
      "GET /projects/ofukuro/invites": () => ({
        status: 200,
        body: { data: pending, meta: { max_members: 3 } },
      }),
    });
    renderAt("/mypage");
    const panel = await openTeam();
    expect(await within(panel).findByText("チームは3人までです")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "招待する" })).not.toBeInTheDocument();
  });

  it("owner以外は一覧だけを見て、自分で抜けられる", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      ...mypageBase,
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: team("member") } }),
      "DELETE /projects/ofukuro/members/me": () => ({ status: 204 }),
    });
    renderAt("/mypage");
    const panel = await openTeam();
    expect(await within(panel).findByText("けん")).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "外す" })).not.toBeInTheDocument();
    expect(within(panel).queryByLabelText(/招待する人のメールアドレス/)).not.toBeInTheDocument();
    // 招待中の一覧は owner しか読めないので、呼ばない
    expect(calls.map((c) => c.key)).not.toContain("GET /projects/ofukuro/invites");

    await userEvent.click(within(panel).getByRole("button", { name: "チームから抜ける" }));
    expect(window.confirm).toHaveBeenCalledWith("「おふくろの味」のチームから抜けますか？");
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "おふくろの味のチーム" }),
      ).not.toBeInTheDocument(),
    );
    expect(calls.map((c) => c.key)).toContain("DELETE /projects/ofukuro/members/me");
  });
});

const TOKEN = "a".repeat(64);
const preview = (over: Partial<InvitePreview> = {}): InvitePreview => ({
  status: "usable",
  project: { slug: "ofukuro", title: "おふくろの味" },
  invited_by: { display_name: "まお" },
  expires_at: "2026-12-25T03:00:00.000Z",
  matches_you: true,
  ...over,
});

describe("S-20 チームへの招待", () => {
  it("招待先のアカウントでログインしていれば、チームに入ってダッシュボードへ進む", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      [`GET /invites/${TOKEN}`]: () => ({ status: 200, body: { data: preview() } }),
      [`POST /invites/${TOKEN}/accept`]: () => ({
        status: 200,
        body: { data: { slug: "ofukuro" } },
      }),
    });
    const router = renderAt(`/invites/${TOKEN}`);
    expect(
      await screen.findByText("まおさんから、作品「おふくろの味」のチームに招待されています。"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "チームに入る" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/ofukuro/dashboard"));
    expect(calls.map((c) => c.key)).toContain(`POST /invites/${TOKEN}/accept`);
  });

  it("ログインしていなければ、ログインと登録からこの画面に戻れるようにする", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      [`GET /invites/${TOKEN}`]: () => ({
        status: 200,
        body: { data: preview({ matches_you: null }) },
      }),
    });
    const router = renderAt(`/invites/${TOKEN}`);
    expect(await screen.findByText("ログインしてから招待を受けてください。")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "チームへの招待" })).getByRole("link", {
        name: "登録する",
      }),
    ).toHaveAttribute("href", "/register");
    await userEvent.click(
      within(screen.getByRole("region", { name: "チームへの招待" })).getByRole("link", {
        name: "ログイン",
      }),
    );
    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.state).toEqual({ from: `/invites/${TOKEN}` });
  });

  it("別のアカウントでログインしていたら、招待先を出さずにログインし直すよう伝える", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      [`GET /invites/${TOKEN}`]: () => ({
        status: 200,
        body: { data: preview({ matches_you: false }) },
      }),
    });
    renderAt(`/invites/${TOKEN}`);
    expect(
      await screen.findByText("招待されたメールアドレスのアカウントでログインしてください。"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "チームに入る" })).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "ログアウトして、ログインし直す" }),
    ).toBeInTheDocument();
  });

  it("期限切れ、使用済み、見つからない招待は、理由を出す", async () => {
    for (const [handler, text] of [
      [
        () => ({
          status: 200,
          body: { data: preview({ status: "expired", project: null, invited_by: null }) },
        }),
        /期限が切れています/,
      ],
      [
        () => ({
          status: 200,
          body: { data: preview({ status: "accepted", project: null, invited_by: null }) },
        }),
        /もう使われています/,
      ],
      [
        () => ({ status: 404, body: { error: { code: "not_found", message: "見つかりません" } } }),
        /見つかりませんでした/,
      ],
    ] as const) {
      mockFetch({ "GET /auth/me": guestMe, [`GET /invites/${TOKEN}`]: handler });
      renderAt(`/invites/${TOKEN}`);
      expect(await screen.findByText(text)).toBeInTheDocument();
      cleanup();
    }
  });
});

describe("S-06b チームの仲間を招待", () => {
  it("登録のすぐあとに招待でき、送った人を並べて次へ進める", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...team("owner"), members: [team("owner").members[0]] } },
      }),
      "GET /projects/ofukuro/invites": () => ({
        status: 200,
        body: { data: [], meta: { max_members: 6 } },
      }),
      "POST /projects/ofukuro/invites": (init) => ({
        status: 201,
        body: {
          data: { id: "6", email: body(init).email, expires_at: "2099-01-01T00:00:00.000Z" },
        },
      }),
    });
    const router = renderAt("/projects/ofukuro/invite");
    const page = await screen.findByRole("region", { name: "チームの仲間を招待しますか" });
    expect(await within(page).findByText("あと5人招待できます")).toBeInTheDocument();
    // まだだれにも送っていなければ、あとで招待できる
    expect(within(page).getByRole("link", { name: "あとで招待する" })).toHaveAttribute(
      "href",
      "/projects/ofukuro",
    );
    expect(
      within(page).getByText(/マイページの自分の作品の「チーム」から招待できます/),
    ).toBeInTheDocument();

    await userEvent.type(
      within(page).getByLabelText(/招待する人のメールアドレス/),
      "taro@stu.example.ac.jp",
    );
    await userEvent.click(within(page).getByRole("button", { name: "招待する" }));
    const list = await within(page).findByRole("list");
    expect(within(list).getByText("taro@stu.example.ac.jp")).toBeInTheDocument();
    expect(calls.map((c) => c.key)).toContain("POST /projects/ofukuro/invites");

    expect(within(page).queryByRole("link", { name: "あとで招待する" })).not.toBeInTheDocument();
    await userEvent.click(within(page).getByRole("link", { name: "次へ" }));
    expect(router.state.location.pathname).toBe("/projects/ofukuro");
  });

  it("作品のページから来たら、もう1人ずつ欄を足してまとめて送り、送れなかった人だけ欄に残す", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      "GET /projects/ofukuro": () => ({
        status: 200,
        body: { data: { ...team("owner"), members: [team("owner").members[0]] } },
      }),
      "GET /projects/ofukuro/invites": () => ({
        status: 200,
        body: { data: [], meta: { max_members: 6 } },
      }),
      "POST /projects/ofukuro/invites": (init) =>
        body(init).email === "bad@example"
          ? {
              status: 422,
              body: {
                error: {
                  code: "validation_failed",
                  message: "入力を確かめてください",
                  fields: { email: "メールアドレスの形が正しくありません" },
                },
              },
            }
          : {
              status: 201,
              body: {
                data: { id: "6", email: body(init).email, expires_at: "2099-01-01T00:00:00.000Z" },
              },
            },
    });
    const router = renderAt("/projects/ofukuro/invite?from=project");
    const page = await screen.findByRole("region", { name: "チームに招待する" });
    const user = userEvent.setup();
    await user.type(
      await within(page).findByLabelText("招待する人のメールアドレス"),
      "taro@stu.example.ac.jp",
    );
    await user.click(within(page).getByRole("button", { name: "もう1人" }));
    await user.type(within(page).getByLabelText("2人目のメールアドレス"), "bad@example");
    await user.click(within(page).getByRole("button", { name: "もう1人" }));
    await user.type(within(page).getByLabelText("3人目のメールアドレス"), "jiro@stu.example.ac.jp");
    // 足した欄は消せる
    await user.click(within(page).getByRole("button", { name: "もう1人" }));
    await user.click(within(page).getByRole("button", { name: "4人目の欄を消す" }));
    expect(within(page).queryByLabelText("4人目のメールアドレス")).toBeNull();

    await user.click(within(page).getByRole("button", { name: "3人に招待を送る" }));
    expect(await within(page).findByRole("status")).toHaveTextContent("2人に招待を送りました");
    expect(calls.filter((c) => c.key === "POST /projects/ofukuro/invites")).toHaveLength(3);
    // 送れなかった人だけ、理由と一緒に欄に残る
    expect(within(page).getByLabelText("招待する人のメールアドレス")).toHaveValue("bad@example");
    expect(within(page).getByText("メールアドレスの形が正しくありません")).toBeInTheDocument();

    await user.click(within(page).getByRole("link", { name: "作品のページへ戻る" }));
    expect(router.state.location.pathname).toBe("/projects/ofukuro");
  });

  it("ownerでなければ招待の欄を出さない", async () => {
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
      "GET /projects/ofukuro": () => ({ status: 200, body: { data: team("member") } }),
    });
    renderAt("/projects/ofukuro/invite");
    expect(await screen.findByText(/招待できるのは、作品を登録した人/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/招待する人のメールアドレス/)).not.toBeInTheDocument();
    expect(calls.map((c) => c.key)).not.toContain("GET /projects/ofukuro/invites");
  });
});
