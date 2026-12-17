import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { afterSignupPath } from "../src/pages/welcome-ai/WelcomeAiPage";
import { mockFetch, renderAt, sampleUser } from "./helpers";

const loggedIn = () => ({ status: 200, body: { data: { user: sampleUser, csrf_token: "t1" } } });

describe("S-04c どのAIをよく使いますか", () => {
  it("3つのAIと、一番下につながないを出し、つながないなら元の行き先へ進む", async () => {
    mockFetch({ "GET /auth/me": loggedIn });
    const router = renderAt(`/welcome/ai?next=${encodeURIComponent("/mypage")}`);
    const group = await screen.findByRole("group", { name: "つなぐAI" });
    expect([...group.querySelectorAll("button, a")].map((a) => a.textContent)).toEqual([
      "Claude",
      "ChatGPT",
      "Gemini",
      "つながない",
    ]);
    await userEvent.setup().click(screen.getByRole("link", { name: "つながない" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mypage"));
  });

  it("AIを押すと、URLをコピーしてそのAIの設定を開き、次へ進むで元の行き先へ戻る", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    mockFetch({ "GET /auth/me": loggedIn });
    const router = renderAt(`/welcome/ai?next=${encodeURIComponent("/mypage")}`);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "ChatGPT" }));
    expect(open).toHaveBeenCalledWith(
      "https://chatgpt.com/#settings/Connectors",
      "_blank",
      "noopener",
    );
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/api/mcp`);
    expect(screen.getByRole("status")).toHaveTextContent("ChatGPTの設定に貼ってください");
    await user.click(screen.getByRole("link", { name: "次へ進む" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/mypage"));
  });

  it("外のサイトには進まない。AIとつなぐ途中（/connect）で登録した人には聞かない", () => {
    expect(afterSignupPath("/connect?client_id=a")).toBe("/connect?client_id=a");
    expect(afterSignupPath("//evil.example")).toBe(`/welcome/ai?next=${encodeURIComponent("/")}`);
  });
});
