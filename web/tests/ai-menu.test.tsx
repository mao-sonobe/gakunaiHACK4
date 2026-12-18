import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiConnectButton } from "../src/features/me/AiConnectMenu";
import { guestMe, mockFetch } from "./helpers";

const claude = {
  id: "7",
  name: "Claude",
  host: "claude.ai",
  last_used_at: null,
  created_at: "2026-12-01T00:00:00+09:00",
};

function renderButton() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AiConnectButton />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("右上のAIとつなぐボタン", () => {
  it("押すと窓が開き、つないでいるAIを切れる。ほかのAIだけをつなぐボタンに出す", async () => {
    let list = [claude];
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "GET /me/mcp-connections": () => ({ status: 200, body: { data: list } }),
      "DELETE /me/mcp-connections/7": () => {
        list = [];
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    renderButton();

    const button = await screen.findByRole("button", { name: "AIとつなぐ（つないでいます）" });
    expect(screen.getByRole("dialog", { hidden: true })).not.toBeVisible();
    await user.click(button);
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    expect(dialog).toBeVisible();

    const rows = within(dialog).getByRole("list", { name: "つないでいるAI" });
    expect(rows).toHaveTextContent("Claude");
    expect(rows).toHaveTextContent("まだ使っていません");
    expect(within(dialog).getByRole("heading", { name: "ほかのAIもつなぐ" })).toBeVisible();
    expect(within(dialog).queryByRole("button", { name: "Claude" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "ChatGPT" })).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Claudeとのつながりを切る" }));
    await waitFor(() =>
      expect(calls.some((c) => c.key === "DELETE /me/mcp-connections/7")).toBe(true),
    );
    expect(await within(dialog).findByRole("button", { name: "Claude" })).toBeVisible();
    expect(screen.getByRole("button", { name: "AIとつなぐ" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(dialog).not.toBeVisible();
  });

  it("閉じるボタン、もう一度押すで窓が閉じる", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }) });
    const user = userEvent.setup();
    renderButton();

    const button = await screen.findByRole("button", { name: "AIとつなぐ" });
    await user.click(button);
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    await user.click(within(dialog).getByRole("button", { name: "閉じる" }));
    expect(dialog).not.toBeVisible();
    expect(button).toHaveFocus();

    await user.click(button);
    expect(dialog).toBeVisible();
    await user.click(button);
    expect(dialog).not.toBeVisible();
  });

  it("AIを選ぶと、URLのコピー、設定を開く、許可するの手順と、つないだあとの頼み方を出す", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }) });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "AIとつなぐ" }));
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    expect(within(dialog).getByRole("heading", { name: "使っているAIを選びます" })).toBeVisible();
    expect(within(dialog).queryByText(/claude mcp add/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "ChatGPT" }));
    expect(within(dialog).getByRole("button", { name: "ChatGPT" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    const steps = within(dialog).getByRole("list", { name: "ChatGPTとのつなぎ方" });
    const url = `${window.location.origin}/api/mcp`;
    expect(within(steps).getByText(url)).toBeVisible();
    await user.click(within(steps).getByRole("button", { name: "URLをコピー" }));
    expect(await navigator.clipboard.readText()).toBe(url);
    expect(within(steps).getByText(/カスタム MCP サーバーを追加/)).toBeVisible();
    expect(
      within(steps).getByText("3. 最後に「学内フィードバック に進む」を押します"),
    ).toBeVisible();
    expect(within(steps).getByRole("link", { name: "ChatGPTの設定を開く" })).toHaveAttribute(
      "href",
      "https://chatgpt.com/plugins",
    );
    expect(within(steps).getByText("4. 許可の画面で「許可する」を押します")).toBeVisible();

    expect(within(dialog).getByRole("heading", { name: "つないだら、こう頼めます" })).toBeVisible();
    expect(within(dialog).getByText(/＠を打ち、作ったプラグインを選んで/)).toBeVisible();
    expect(within(dialog).getByText(/届いたレビューをまとめて/)).toBeVisible();

    // Claudeは、追加のあとに一覧の「接続する」を押さないとつながらない
    await user.click(within(dialog).getByRole("button", { name: "Claude" }));
    const claude = within(dialog).getByRole("list", { name: "Claudeとのつなぎ方" });
    expect(within(claude).getByText("3. 最後に「接続する」を押します")).toBeVisible();
    expect(within(claude).getByText(/追加しただけでは、まだつながっていません/)).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Gemini" }));
    const gemini = within(dialog).getByRole("list", { name: "Geminiとのつなぎ方" });
    expect(within(gemini).getByText("3. 許可の画面で「許可する」を押します")).toBeVisible();
    expect(within(dialog).getByText(/学校や仕事のGoogleアカウントでは使えません/)).toBeVisible();
    expect(within(dialog).getByRole("link", { name: "Geminiの設定を開く" })).toHaveAttribute(
      "href",
      "https://gemini.google.com/customize/connectors",
    );
    expect(within(dialog).getByText(/アメリカの18歳以上/)).toBeVisible();
  });

  it("Claudeの設定を開いてから戻ると、まだつながっていなければ接続するの押し忘れを知らせる", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }) });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "AIとつなぐ" }));
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    await user.click(within(dialog).getByRole("button", { name: "Claude" }));
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();

    const link = within(dialog).getByRole("link", { name: "Claudeの設定を開く" });
    link.addEventListener("click", (e) => e.preventDefault());
    await user.click(link);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "まだつながっていません。Claudeの画面で、最後に「接続する」を押しましたか？",
    );
  });
});
