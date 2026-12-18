import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VerifyCampusPage } from "../src/pages/verify/VerifyCampusPage";
import { guestMe, mockFetch } from "./helpers";

const token = "a".repeat(64);

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/verify/campus?token=${token}`]}>
        <Routes>
          <Route path="/verify/campus" element={<VerifyCampusPage />} />
          <Route path="/login" element={<p>ログインの画面</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("S-12c 学内のメールの確認", () => {
  it("ログインしていないブラウザで開いても、ログインの画面に移らず、トークンだけで確かめられる", async () => {
    const calls = mockFetch({
      "GET /auth/me": guestMe,
      "POST /campus-verification/confirm": () => ({
        status: 200,
        body: { data: { user: { display_name: "mao", affiliation: "campus" } } },
      }),
    });
    const user = userEvent.setup();
    renderPage();

    const button = await screen.findByRole("button", { name: "学内として確認する" });
    expect(screen.queryByText("ログインの画面")).not.toBeInTheDocument();
    expect(screen.getByText(/ログインしていなくても確かめられます/)).toBeVisible();
    await user.click(button);

    expect(await screen.findByRole("status")).toHaveTextContent("学内として確認しました");
    expect(screen.getByRole("link", { name: "ログインする" })).toHaveAttribute("href", "/login");
    const sent = calls.find((c) => c.key === "POST /campus-verification/confirm");
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ token });
  });
});
