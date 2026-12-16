import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { guestMe, mockFetch, renderAt, sampleUser } from "./helpers";

describe("ログインと登録", () => {
  it("ログインできたらトップへ移り、ヘッダーに名前とログアウトが出る", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "POST /auth/login": () => ({
        status: 200,
        body: { data: { user: sampleUser, csrf_token: "t2" } },
      }),
    });
    const router = renderAt("/login");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/メールアドレス/), "mao@stu.example.ac.jp");
    await user.type(screen.getByLabelText(/パスワード/), "correct horse");
    await user.click(screen.getByRole("button", { name: "ログイン" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await screen.findByRole("link", { name: "マイページ（まお）" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ログアウト" })).toBeInTheDocument();
    const login = calls.find((c) => c.key === "POST /auth/login");
    expect(JSON.parse(String(login?.init?.body))).toEqual({
      email: "mao@stu.example.ac.jp",
      password: "correct horse",
    });
  });

  it("ログインに失敗したら、サーバーの文をフォームの上に出す", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "POST /auth/login": () => ({
        status: 401,
        body: {
          error: {
            code: "unauthenticated",
            message: "メールアドレスかパスワードが違います",
          },
        },
      }),
    });
    renderAt("/login");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/メールアドレス/), "a@b.jp");
    await user.type(screen.getByLabelText(/パスワード/), "wrong");
    await user.click(screen.getByRole("button", { name: "ログイン" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "メールアドレスかパスワードが違います",
    );
  });

  it("登録の入力エラーは、項目ごとに入力欄の下に出す", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "POST /auth/register": () => ({
        status: 422,
        body: {
          error: {
            code: "validation_failed",
            message: "入力内容を確認してください",
            fields: { password: "10文字以上にしてください" },
          },
        },
      }),
    });
    renderAt("/register");
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/表示名/), "まお");
    await user.type(screen.getByLabelText(/メールアドレス/), "mao@stu.example.ac.jp");
    await user.type(screen.getByLabelText(/パスワード/), "short");
    await user.click(screen.getByRole("button", { name: "登録する" }));

    const password = screen.getByLabelText(/パスワード/);
    await waitFor(() => expect(password).toHaveAttribute("aria-invalid", "true"));
    expect(password).toHaveAccessibleDescription(/10文字以上にしてください/);
    expect(screen.getByRole("alert")).toHaveTextContent("入力内容を確認してください");
  });

  it("ログアウトすると、ヘッダーがログインと登録に戻る", async () => {
    let loggedIn = true;
    mockFetch({
      "GET /auth/me": () => ({
        status: 200,
        body: { data: { user: loggedIn ? sampleUser : null, csrf_token: "t" } },
      }),
      "POST /auth/logout": () => {
        loggedIn = false;
        return { status: 204 };
      },
    });
    renderAt("/");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "ログアウト" }));
    expect(await screen.findByRole("link", { name: "ログイン" })).toBeInTheDocument();
  });

  it("守られたページでログアウトしても、ログイン画面はそのページを覚えない", async () => {
    let loggedIn = true;
    mockFetch({
      "GET /auth/me": () => ({
        status: 200,
        body: { data: { user: loggedIn ? sampleUser : null, csrf_token: "t" } },
      }),
      "POST /auth/logout": () => {
        loggedIn = false;
        return { status: 204 };
      },
      "GET /tags": () => ({ status: 200, body: { data: [] } }),
      "GET /projects?sort=new": () => ({ status: 200, body: { data: [] } }),
    });
    const router = renderAt("/projects/new");
    const visited: string[] = [];
    router.subscribe((state) => visited.push(state.location.pathname));
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "ログアウト" }));
    expect(await screen.findByRole("link", { name: "ログイン" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
    // 途中でログイン画面に寄ると、そこで元のページを覚えてしまう
    expect(visited).not.toContain("/login");
  });

  it("ログインが要るページから来たら、ログインのあとにクエリごと戻る", async () => {
    let loggedIn = false;
    mockFetch({
      "GET /auth/me": () => ({
        status: 200,
        body: { data: { user: loggedIn ? sampleUser : null, csrf_token: "t" } },
      }),
      "POST /auth/login": () => {
        loggedIn = true;
        return { status: 200, body: { data: { user: sampleUser, csrf_token: "t2" } } };
      },
      "GET /tags": () => ({ status: 200, body: { data: [] } }),
    });
    const router = renderAt("/projects/new?from=mail");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText(/メールアドレス/), "mao@stu.example.ac.jp");
    await user.type(screen.getByLabelText(/パスワード/), "long-enough-pass");
    await user.click(screen.getByRole("button", { name: "ログイン" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/new"));
    expect(router.state.location.search).toBe("?from=mail");
  });
});
