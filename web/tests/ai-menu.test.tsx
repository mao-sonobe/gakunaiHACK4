import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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
    // つないだAIには✓を付け、押せないようにする
    expect(
      within(dialog).getByRole("button", { name: "Claude （つないでいます）" }),
    ).toBeDisabled();
    expect(within(dialog).getByRole("button", { name: "ChatGPT" })).toBeEnabled();

    await user.click(within(dialog).getByRole("button", { name: "Claudeとのつながりを切る" }));
    await waitFor(() =>
      expect(calls.some((c) => c.key === "DELETE /me/mcp-connections/7")).toBe(true),
    );
    expect(await within(dialog).findByRole("button", { name: "Claude" })).toBeEnabled();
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

  it("AIを選ぶと、URLのコピーと設定を開くまでを1回で行い、許可するまでの動画を出す", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }) });
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "AIとつなぐ" }));
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    expect(within(dialog).getByRole("heading", { name: "使っているAIを選びます" })).toBeVisible();
    expect(within(dialog).queryByText(/claude mcp add/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "ChatGPT" }));

    const url = `${window.location.origin}/api/mcp`;
    expect(open).toHaveBeenCalledWith(
      "https://chatgpt.com/plugins",
      "_blank",
      "noopener,noreferrer",
    );
    expect(await navigator.clipboard.readText()).toBe(url);
    const panel = within(dialog).getByRole("group", { name: "ChatGPTとのつなぎ方" });
    expect(
      await within(panel).findByText("URLをコピーして、ChatGPTの設定を開きました。"),
    ).toBeVisible();
    // そのAIの画面での操作は、文でなく動画で見せる
    const video = within(panel).getByLabelText("ChatGPTの画面で、許可するまでの操作の動画");
    expect(video).toHaveAttribute("src", "/videos/connect-chatgpt.mp4");
    expect(within(panel).queryByText(/カスタム MCP サーバーを追加/)).not.toBeInTheDocument();
    expect(
      within(panel).getByRole("link", { name: "ChatGPTの設定をもう一度開く" }),
    ).toHaveAttribute("href", "https://chatgpt.com/plugins");

    // 動画がまだないときは、文の手順を代わりに出す
    fireEvent.error(video);
    const steps = within(panel).getByRole("list", { name: "ChatGPTの画面での操作" });
    expect(within(steps).getByText(/カスタム MCP サーバーを追加/)).toBeVisible();
    expect(
      within(steps).getByText("2. 最後に「学内フィードバック に進む」を押します"),
    ).toBeVisible();
    expect(within(steps).getByText("3. 許可の画面で「許可する」を押します")).toBeVisible();

    expect(within(dialog).getByRole("heading", { name: "つないだら、こう頼めます" })).toBeVisible();
    expect(within(dialog).getByText(/＠を打ち、作ったプラグインを選んで/)).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Gemini" }));
    expect(open).toHaveBeenLastCalledWith(
      "https://gemini.google.com/customize/connectors",
      "_blank",
      "noopener,noreferrer",
    );
    const gemini = within(dialog).getByRole("group", { name: "Geminiとのつなぎ方" });
    expect(
      within(gemini).getByLabelText("Geminiの画面で、許可するまでの操作の動画"),
    ).toHaveAttribute("src", "/videos/connect-gemini.mp4");
    expect(within(dialog).getByText(/学校や仕事のGoogleアカウントでは使えません/)).toBeVisible();
    expect(within(dialog).getByText(/アメリカの18歳以上/)).toBeVisible();
  });

  it("Claudeの設定を開いてから戻ると、まだつながっていなければ接続するの押し忘れを知らせる", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }) });
    vi.spyOn(window, "open").mockReturnValue(null);
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "AIとつなぐ" }));
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    await user.click(within(dialog).getByRole("button", { name: "Claude" }));
    expect(within(dialog).queryByRole("status")).not.toBeInTheDocument();

    document.dispatchEvent(new Event("visibilitychange"));
    expect(await within(dialog).findByRole("status")).toHaveTextContent(
      "まだつながっていません。Claudeの画面で、最後に「接続する」を押しましたか？",
    );
  });
});
