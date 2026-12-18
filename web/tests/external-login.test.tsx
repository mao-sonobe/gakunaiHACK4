import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { guestMe, mockFetch, renderAt, sampleUser } from "./helpers";

const providers = (google: boolean, github: boolean) => () => ({
  status: 200,
  body: { data: { google, github } },
});
const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t1" } } });

describe("GoogleとGitHubのログイン", () => {
  it("設定してあるものだけボタンを出し、ログイン後の戻り先を渡す", async () => {
    mockFetch({ "GET /auth/me": guestMe, "GET /auth/providers": providers(true, false) });
    renderAt("/connect?client_id=a&state=b");
    const link = await screen.findByRole("link", { name: "Googleで続ける" });
    expect(link).toHaveAttribute(
      "href",
      `/api/auth/google/start?return_to=${encodeURIComponent("/connect?client_id=a&state=b")}`,
    );
    expect(screen.queryByRole("link", { name: "GitHubで続ける" })).not.toBeInTheDocument();
  });

  it("登録の画面でも、GoogleやGitHubで登録できる", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "GET /auth/providers": () => ({
        status: 200,
        body: { data: { google: true, github: true } },
      }),
    });
    renderAt("/register");
    const google = await screen.findByRole("link", { name: "Googleで登録" });
    expect(google).toHaveAttribute("href", "/api/auth/google/start?return_to=%2F");
    expect(screen.getByRole("link", { name: "GitHubで登録" })).toBeInTheDocument();
  });

  it("失敗して戻ったら理由を出し、別のサイトへの戻り先は使わない", async () => {
    mockFetch({ "GET /auth/me": guestMe, "GET /auth/providers": providers(true, true) });
    renderAt("/login?error=email_taken&return_to=//evil.example");
    expect(await screen.findByRole("alert")).toHaveTextContent("すでに登録されています");
    expect(await screen.findByRole("link", { name: "GitHubで続ける" })).toHaveAttribute(
      "href",
      "/api/auth/github/start?return_to=%2F",
    );
  });

  it("初めての人は、表示名を決めてから元の画面に進む", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "GET /auth/external/pending": () => ({
        status: 200,
        body: { data: { provider: "google", email: "a@stu.example.ac.jp", display_name: "本名" } },
      }),
      "POST /auth/external/complete": () => ({
        status: 201,
        body: { data: { user: sampleUser, csrf_token: "t2", return_to: "/mypage" } },
      }),
    });
    const router = renderAt("/register/complete");
    const user = userEvent.setup();
    const name = await screen.findByLabelText(/表示名/);
    expect(name).toHaveValue("本名");
    await user.clear(name);
    await user.type(name, "まお");
    await user.click(screen.getByRole("button", { name: "この名前で始める" }));
    // 登録のすぐあとは、どのAIを使うかを聞く画面に進み、そのあと元の行き先に戻る
    await waitFor(() => expect(router.state.location.pathname).toBe("/welcome/ai"));
    expect(router.state.location.search).toBe(`?next=${encodeURIComponent("/mypage")}`);
    const sent = calls.find((c) => c.key === "POST /auth/external/complete");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ display_name: "まお" });
  });
});

describe("MCPの許可", () => {
  it("つなぐアプリと戻り先を出し、許可したらアプリに戻る", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    const calls = mockFetch({
      "GET /auth/me": loggedIn,
      "GET /oauth/authorize?client_id=a&state=b": () => ({
        status: 200,
        body: { data: { client_name: "Claude Code", redirect_host: "localhost", local: true } },
      }),
      "POST /oauth/authorize": () => ({
        status: 200,
        body: { data: { redirect_to: "http://localhost:1/callback?code=c" } },
      }),
    });
    renderAt("/connect?client_id=a&state=b");
    expect(
      await screen.findByRole("heading", { name: "Claude Codeとつなぎますか" }),
    ).toBeInTheDocument();
    expect(screen.getByText("このパソコンの中のアプリ")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "できるようになること" })).toHaveTextContent(
      "集計を見る",
    );
    expect(screen.queryByRole("region", { name: "できないこと" })).not.toBeInTheDocument();
    expect(
      screen.getByText(/許可しなくても、ふだんの機能はこれまでどおり使えます/),
    ).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "許可する" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("http://localhost:1/callback?code=c"));
    const sent = calls.find((c) => c.key === "POST /oauth/authorize");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({
      request: { client_id: "a", state: "b" },
      allow: true,
    });
  });

  it("おかしな依頼なら、ボタンを出さずに理由を出す", async () => {
    mockFetch({
      "GET /auth/me": loggedIn,
      "GET /oauth/authorize?client_id=x": () => ({
        status: 400,
        body: {
          error: { code: "bad_request", message: "つなぐアプリからの情報が正しくありません" },
        },
      }),
    });
    renderAt("/connect?client_id=x");
    expect(await screen.findByRole("alert")).toHaveTextContent("正しくありません");
    expect(screen.queryByRole("button", { name: "許可する" })).not.toBeInTheDocument();
  });
});
