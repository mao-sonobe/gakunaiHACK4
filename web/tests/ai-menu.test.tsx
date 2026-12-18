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

  it("AIを押すと、URLをコピーしてそのAIの設定を開く", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }) });
    const open = vi.fn();
    vi.stubGlobal("open", open);
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "AIとつなぐ" }));
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    expect(within(dialog).getByRole("heading", { name: "使っているAIを選びます" })).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Gemini" }));

    expect(open).toHaveBeenCalledWith("https://gemini.google.com/", "_blank", "noopener");
    expect(await navigator.clipboard.readText()).toBe(`${window.location.origin}/api/mcp`);
    expect(within(dialog).getByText(/Geminiの設定を開きました/)).toBeVisible();
  });

  it("Claudeをまだつないでいなければ、Claude Codeの1行コマンドを出してコピーできる", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [] } }) });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "AIとつなぐ" }));
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    const command = `claude mcp add --transport http gakunai-feedback ${window.location.origin}/api/mcp`;
    expect(
      within(dialog).getByRole("heading", { name: "Claude Codeなら1行でつなげます" }),
    ).toBeVisible();
    expect(within(dialog).getByText(command)).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "コマンドをコピー" }));
    expect(await navigator.clipboard.readText()).toBe(command);
  });

  it("Claudeをつないでいれば、Claude Codeのコマンドは出さない", async () => {
    mockFetch({ "GET /me/mcp-connections": () => ({ status: 200, body: { data: [claude] } }) });
    const user = userEvent.setup();
    renderButton();

    await user.click(await screen.findByRole("button", { name: "AIとつなぐ（つないでいます）" }));
    const dialog = screen.getByRole("dialog", { name: "AIとつなぐ" });
    expect(within(dialog).queryByText(/claude mcp add/)).not.toBeInTheDocument();
  });
});
