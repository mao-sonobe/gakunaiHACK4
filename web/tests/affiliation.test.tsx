import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Avatar } from "../src/components/Avatar";
import { guestMe, mockFetch, renderAt, sampleUser } from "./helpers";

describe("学内の認証とOB・OGの申請", () => {
  it("登録で卒業したを選ぶと、名前と卒業年度も一緒に送り、申請したことを知らせる", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "POST /auth/register": () => ({
        status: 201,
        body: {
          data: { user: sampleUser, csrf_token: "t2", alumni_application: { status: "pending" } },
        },
      }),
    });
    renderAt("/register");
    const user = userEvent.setup();
    expect(screen.getByLabelText(/大学のメールアドレス/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "卒業した" }));
    await user.type(screen.getByLabelText(/表示名/), "まお");
    await user.type(screen.getByLabelText(/^メールアドレス/), "ob@example.com");
    await user.type(screen.getByLabelText(/パスワード/), "correct horse battery");
    await user.type(screen.getByLabelText(/在学中の名前/), "佐藤 花子");
    await user.type(screen.getByLabelText(/卒業年度/), "2024");
    await user.click(screen.getByRole("button", { name: "登録する" }));

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "申請しました。運営が確かめたら通知します",
      ),
    );
    const body = JSON.parse(String(calls.find((c) => c.key === "POST /auth/register")?.init?.body));
    expect(body).toMatchObject({
      status: "alumni",
      alumni_name: "佐藤 花子",
      graduation_year: 2024,
    });
  });

  it("縁取りは読み上げ用の名前でも分かる。承認待ちには付けない", () => {
    const { rerender } = render(<Avatar name="まお" affiliation="alumni" popular />);
    expect(
      screen.getByRole("img", { name: "OB・OG、レビューをたくさんもらっています" }),
    ).toBeInTheDocument();
    rerender(<Avatar name="まお" affiliation="pending" />);
    expect(screen.queryByRole("img")).toBeNull();
  });
});
