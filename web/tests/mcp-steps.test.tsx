import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { McpConnectSteps } from "../src/features/me/McpConnectSteps";

describe("AIとつなぐ手順", () => {
  it("Claudeの手順を先に出し、ChatGPTとGemini CLIは開くと出る", async () => {
    const user = userEvent.setup();
    render(<McpConnectSteps />);
    const url = `${window.location.origin}/api/mcp`;
    expect(
      screen.getByText(`claude mcp add --transport http gakunai-feedback ${url}`),
    ).toBeVisible();

    const gemini = screen.getByText(`gemini mcp add --transport http gakunai-feedback ${url}`);
    expect(gemini).not.toBeVisible();
    await user.click(screen.getByText("ChatGPTやGemini CLIでつなぐ"));
    expect(gemini).toBeVisible();
    expect(screen.getByRole("heading", { name: "ChatGPT" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Geminiのコマンドをコピー" }));
    expect(await navigator.clipboard.readText()).toBe(
      `gemini mcp add --transport http gakunai-feedback ${url}`,
    );
  });

  it("手元のURLでは、ChatGPTにはつなげないと書く", () => {
    render(<McpConnectSteps />);
    // テストの画面は localhost で動く
    expect(screen.getByText(/このパソコンの中のURLでは使えません/)).toBeInTheDocument();
  });
});
