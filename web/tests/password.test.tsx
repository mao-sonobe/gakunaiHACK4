import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { guestMe, mockFetch, renderAt } from "./helpers";

const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));

describe("S-05 パスワードの再設定", () => {
  it("ログインの画面から来て、メールアドレスを送る。登録があるかどうかは言わない", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "GET /auth/providers": () => ({ status: 200, body: { data: [] } }),
      "POST /auth/password/forgot": () => ({ status: 200, body: { data: {} } }),
    });
    renderAt("/login");
    await userEvent.click(await screen.findByRole("link", { name: "パスワードを忘れたとき" }));
    await userEvent.type(await screen.findByLabelText(/メールアドレス/), "mao@stu.example.ac.jp");
    await userEvent.click(screen.getByRole("button", { name: "メールを送る" }));
    expect(await screen.findByRole("status")).toHaveTextContent("登録されていれば");
    expect(body(calls.find((c) => c.key === "POST /auth/password/forgot")!.init)).toEqual({
      email: "mao@stu.example.ac.jp",
    });
  });

  it("リンクのトークンをURLから消して持ち、新しいパスワードを送る", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "POST /auth/password/reset": () => ({ status: 200, body: { data: {} } }),
    });
    window.history.replaceState(null, "", "/password/reset?token=abc123");
    renderAt("/password/reset?token=abc123");
    await screen.findAllByLabelText(/新しいパスワード/);
    await waitFor(() => expect(window.location.search).toBe(""));

    // 確認が合わなければ送らない
    const [first, second] = screen.getAllByLabelText(/新しいパスワード/);
    await userEvent.type(first, "correct-horse-1");
    await userEvent.type(second, "correct-horse-2");
    await userEvent.click(screen.getByRole("button", { name: "パスワードを決め直す" }));
    expect(screen.getByText("上のパスワードと同じものを入れてください")).toBeInTheDocument();
    expect(calls.some((c) => c.key === "POST /auth/password/reset")).toBe(false);

    await userEvent.clear(second);
    await userEvent.type(second, "correct-horse-1");
    await userEvent.click(screen.getByRole("button", { name: "パスワードを決め直す" }));
    expect(await screen.findByRole("status")).toHaveTextContent("パスワードを決め直しました");
    expect(body(calls.find((c) => c.key === "POST /auth/password/reset")!.init)).toEqual({
      token: "abc123",
      password: "correct-horse-1",
    });
  });

  it("期限切れのリンクでは、メールを送り直してもらう", async () => {
    mockFetch({
      "GET /auth/me": guestMe,
      "POST /auth/password/reset": () => ({
        status: 422,
        body: {
          error: {
            code: "validation_failed",
            message: "入力を確かめてください",
            fields: { token: "期限が切れています" },
          },
        },
      }),
    });
    renderAt("/password/reset?token=old");
    const [first, second] = await screen.findAllByLabelText(/新しいパスワード/);
    await userEvent.type(first, "correct-horse-1");
    await userEvent.type(second, "correct-horse-1");
    await userEvent.click(screen.getByRole("button", { name: "パスワードを決め直す" }));
    expect(await screen.findByText(/このリンクは使えなくなっています/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "メールを送り直す" })).toHaveAttribute(
      "href",
      "/password/forgot",
    );
  });

  it("トークンがなければ、メールを送り直す案内だけを出す", async () => {
    mockFetch({ "GET /auth/me": guestMe });
    renderAt("/password/reset");
    expect(await screen.findByText(/リンクが正しくありません/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "パスワードを決め直す" })).toBeNull();
  });
});
