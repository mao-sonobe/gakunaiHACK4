import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { McpConnectSteps } from "../src/features/me/McpConnectSteps";

describe("AIとつなぐ手順", () => {
  it("URLを貼るだけの手順を先に出し、ターミナルの手順は開くと出る", async () => {
    const user = userEvent.setup();
    render(<McpConnectSteps />);
    const url = `${window.location.origin}/api/mcp`;

    await user.click(screen.getByRole("button", { name: "URLをコピー" }));
    expect(await navigator.clipboard.readText()).toBe(url);
    const list = screen.getByRole("list", { name: "どこに貼るか" });
    for (const name of ["Claude（claude.ai、Claude Desktop）", "ChatGPT", "Gemini"]) {
      expect(screen.getByRole("heading", { name })).toBeVisible();
    }
    expect(list).toHaveTextContent("＋カスタム");

    const command = screen.getByText(`claude mcp add --transport http gakunai-feedback ${url}`);
    expect(command).not.toBeVisible();
    await user.click(screen.getByText("ターミナルを使う人へ（Claude Code、Gemini CLI）"));
    expect(command).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Gemini CLIのコマンドをコピー" }));
    expect(await navigator.clipboard.readText()).toBe(
      `gemini mcp add --transport http gakunai-feedback ${url}`,
    );
  });

  it("手元のURLでは、claude.aiやChatGPT、Geminiからはつなげないと書く", () => {
    render(<McpConnectSteps />);
    // テストの画面は localhost で動く
    expect(screen.getByText(/claude.ai、ChatGPT、Geminiからはつなげません/)).toBeInTheDocument();
  });
});
