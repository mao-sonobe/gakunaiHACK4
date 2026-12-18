import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const body = (init: RequestInit | undefined) => JSON.parse(String(init?.body ?? "{}"));
const meWith =
  (patch: Partial<typeof sampleUser> = {}) =>
  () => ({
    status: 200,
    body: { data: { user: { ...sampleUser, ...patch }, csrf_token: "t" } },
  });
const common = {
  "GET /notifications": () => ({ status: 200, body: { data: [], meta: { unread_count: 0 } } }),
  "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }),
};

describe("S-22 アカウント情報", () => {
  it("名前を保存し、ヘッダーのメニューからも来られる", async () => {
    const calls = mockFetch({
      ...common,
      "GET /auth/me": meWith(),
      "PATCH /me": (init) => ({
        status: 200,
        body: { data: { ...sampleUser, display_name: body(init).display_name } },
      }),
    });
    renderAt("/account");
    const name = await screen.findByRole("region", { name: "名前" });
    const field = within(name).getByLabelText(/表示名/);
    await userEvent.clear(field);
    await userEvent.type(field, " はな ");
    await userEvent.click(within(name).getByRole("button", { name: "保存" }));
    expect(await within(name).findByText("名前を保存しました")).toBeInTheDocument();
    expect(body(calls.find((c) => c.key === "PATCH /me")?.init)).toEqual({ display_name: "はな" });

    await userEvent.click(screen.getByRole("button", { name: "メニュー" }));
    expect(screen.getByRole("link", { name: "アカウント情報" })).toHaveAttribute(
      "href",
      "/account",
    );
  });

  it("メールアドレスは今のパスワードと一緒に頼み、確認のメールを送ったと出す", async () => {
    const calls = mockFetch({
      ...common,
      "GET /auth/me": meWith(),
      "POST /me/email": (init) => ({
        status: 202,
        body: { data: { email: body(init).email, expires_at: "2026-12-18T10:00:00+00:00" } },
      }),
    });
    renderAt("/account");
    const email = await screen.findByRole("region", { name: "メールアドレス" });
    expect(within(email).getByText(sampleUser.email)).toBeInTheDocument();
    await userEvent.click(within(email).getByRole("button", { name: "変える" }));
    await userEvent.type(
      within(email).getByLabelText(/新しいメールアドレス/),
      "hanako@example.ac.jp",
    );
    await userEvent.type(within(email).getByLabelText(/今のパスワード/), "old password 123");
    await userEvent.click(within(email).getByRole("button", { name: "確認のメールを送る" }));
    expect(
      await within(email).findByText(/hanako@example.ac.jpに確認のメールを送りました/),
    ).toBeInTheDocument();
    expect(body(calls.find((c) => c.key === "POST /me/email")?.init)).toEqual({
      email: "hanako@example.ac.jp",
      current_password: "old password 123",
    });
  });

  it("パスワードは確認と合わなければ送らず、変えたらほかの端末のことを伝える", async () => {
    const calls = mockFetch({
      ...common,
      "GET /auth/me": meWith(),
      "POST /me/password": () => ({ status: 200, body: { data: sampleUser } }),
    });
    renderAt("/account");
    const pw = await screen.findByRole("region", { name: "パスワード" });
    await userEvent.type(within(pw).getByLabelText(/今のパスワード/), "old password 123");
    await userEvent.type(
      within(pw).getByLabelText(/^新しいパスワード(?!（)/),
      "brand new password",
    );
    await userEvent.type(within(pw).getByLabelText(/新しいパスワード（確認）/), "different one!!");
    await userEvent.click(within(pw).getByRole("button", { name: "変える" }));
    expect(
      await within(pw).findByText("上のパスワードと同じものを入れてください"),
    ).toBeInTheDocument();
    expect(calls.some((c) => c.key === "POST /me/password")).toBe(false);

    const confirm = within(pw).getByLabelText(/新しいパスワード（確認）/);
    await userEvent.clear(confirm);
    await userEvent.type(confirm, "brand new password");
    await userEvent.click(within(pw).getByRole("button", { name: "変える" }));
    expect(await within(pw).findByText(/ほかの端末ではログアウトしました/)).toBeInTheDocument();
    expect(body(calls.find((c) => c.key === "POST /me/password")?.init)).toEqual({
      current_password: "old password 123",
      password: "brand new password",
    });
  });

  it("パスワードのない人には今のパスワードを聞かず、時間がたっていればログインし直してもらう", async () => {
    const calls = mockFetch({
      ...common,
      "GET /auth/me": meWith({ password_set: false }),
      "POST /me/password": () => ({
        status: 403,
        body: {
          error: { code: "reauth_required", message: "確かめるため、もう一度ログインしてください" },
        },
      }),
    });
    renderAt("/account");
    const pw = await screen.findByRole("region", { name: "パスワードを決める" });
    expect(within(pw).queryByLabelText(/今のパスワード/)).toBeNull();
    await userEvent.type(
      within(pw).getByLabelText(/^新しいパスワード(?!（)/),
      "brand new password",
    );
    await userEvent.type(
      within(pw).getByLabelText(/新しいパスワード（確認）/),
      "brand new password",
    );
    await userEvent.click(within(pw).getByRole("button", { name: "決める" }));
    expect(await within(pw).findByRole("link", { name: "ログインする" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(body(calls.find((c) => c.key === "POST /me/password")?.init)).toEqual({
      current_password: null,
      password: "brand new password",
    });
  });

  it("プロフィール画像があれば出し、外せる", async () => {
    const calls = mockFetch({
      ...common,
      "GET /auth/me": meWith({ avatar_url: "/api/files/avatars/3.jpg?v=1" }),
      "DELETE /me/avatar": () => ({ status: 204 }),
    });
    renderAt("/account");
    const avatar = await screen.findByRole("region", { name: "プロフィール画像" });
    expect(avatar.querySelector("img")).toHaveAttribute("src", "/api/files/avatars/3.jpg?v=1");
    await userEvent.click(within(avatar).getByRole("button", { name: "外す" }));
    expect(await within(avatar).findByText("プロフィール画像を外しました")).toBeInTheDocument();
    expect(calls.some((c) => c.key === "DELETE /me/avatar")).toBe(true);
    await waitFor(() => expect(within(avatar).queryByRole("button", { name: "外す" })).toBeNull());
  });
});

describe("S-22 メールアドレスの変更の確認", () => {
  it("開いただけでは変えず、ボタンを押したら変える", async () => {
    const calls = mockFetch({
      ...common,
      "GET /auth/me": meWith(),
      "POST /email-change/confirm": () => ({
        status: 200,
        body: { data: { ...sampleUser, email: "hanako@example.ac.jp" } },
      }),
    });
    renderAt(`/email-change/confirm?token=${"a".repeat(64)}`);
    const button = await screen.findByRole("button", { name: "メールアドレスを変える" });
    expect(calls.some((c) => c.key === "POST /email-change/confirm")).toBe(false);
    await userEvent.click(button);
    expect(await screen.findByText(/hanako@example.ac.jpに変えました/)).toBeInTheDocument();
    expect(body(calls.find((c) => c.key === "POST /email-change/confirm")?.init)).toEqual({
      token: "a".repeat(64),
    });
  });

  it("期限切れのリンクなら、もう一度変えてもらう", async () => {
    mockFetch({
      ...common,
      "GET /auth/me": meWith(),
      "POST /email-change/confirm": () => ({
        status: 400,
        body: {
          error: { code: "invalid_token", message: "リンクが正しくないか、期限が切れています" },
        },
      }),
    });
    renderAt(`/email-change/confirm?token=${"b".repeat(64)}`);
    await userEvent.click(await screen.findByRole("button", { name: "メールアドレスを変える" }));
    expect(await screen.findByText(/このリンクは使えなくなっています/)).toBeInTheDocument();
  });
});
