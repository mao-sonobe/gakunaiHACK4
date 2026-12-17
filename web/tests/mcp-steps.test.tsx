import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { McpConnectSteps } from "../src/features/me/McpConnectSteps";

describe("AIとつなぐ手順", () => {
  it("最初にAIを選び、選んだAIのできることと貼り方を出す", async () => {
    const user = userEvent.setup();
    render(<McpConnectSteps />);
    const url = `${window.location.origin}/api/mcp`;

    expect(screen.queryByRole("button", { name: "URLをコピー" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Gemini" }));
    expect(screen.getByRole("button", { name: "Gemini" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Geminiでできること" })).toBeVisible();
    expect(
      screen.getByText(/つながなくても、作品を出す、使う、レビューを書く、読むことは/),
    ).toBeVisible();
    expect(screen.getByText(/＋カスタム/)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "URLをコピー" }));
    expect(await navigator.clipboard.readText()).toBe(url);

    const command = screen.getByText(`gemini mcp add --transport http gakunai-feedback ${url}`);
    expect(command).not.toBeVisible();
    await user.click(screen.getByText("ターミナルを使う人へ（Gemini CLI）"));
    expect(command).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Gemini CLIのコマンドをコピー" }));
    expect(await navigator.clipboard.readText()).toBe(
      `gemini mcp add --transport http gakunai-feedback ${url}`,
    );
  });

  it("ChatGPTにはターミナルの手順を出さず、Claudeに切りかえるとClaude Codeを出す", async () => {
    const user = userEvent.setup();
    render(<McpConnectSteps />);
    await user.click(screen.getByRole("button", { name: "ChatGPT" }));
    expect(screen.getByRole("heading", { name: "ChatGPTでできること" })).toBeVisible();
    expect(screen.queryByText(/ターミナルを使う人へ/)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Claude" }));
    expect(screen.getByRole("button", { name: "ChatGPT" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByText("ターミナルを使う人へ（Claude Code）")).toBeInTheDocument();
  });

  it("手元のURLでは、選んだAIからはつなげないと書く", async () => {
    render(<McpConnectSteps />);
    await userEvent.setup().click(screen.getByRole("button", { name: "ChatGPT" }));
    // テストの画面は localhost で動く
    expect(screen.getByText(/ChatGPTのサイトやアプリからはつなげません/)).toBeInTheDocument();
  });
});
