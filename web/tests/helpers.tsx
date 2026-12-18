import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { vi } from "vitest";
import { routes } from "../src/app/router";

type Handler = (init: RequestInit | undefined) => { status: number; body?: unknown };

/** "METHOD /path" ごとに返す内容を決めて fetch を差し替える。呼ばれた記録も返す */
export function mockFetch(handlers: Record<string, Handler>) {
  const calls: { key: string; init: RequestInit | undefined }[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${url.replace(/^\/api/, "")}`;
    calls.push({ key, init });
    const handler = handlers[key];
    if (!handler) throw new Error(`fetch の想定外の呼び出し: ${key}`);
    const { status, body } = handler(init);
    return new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fn);
  return calls;
}

export const guestMe = () => ({ status: 200, body: { data: { user: null, csrf_token: "t1" } } });

export const sampleUser = {
  id: "3",
  email: "mao@stu.example.ac.jp",
  display_name: "まお",
  role: "member",
  affiliation: "campus",
  grade: null,
  email_verified: false,
  password_set: true,
  avatar_url: null as string | null,
};

/** strict は、npm run dev と同じく StrictMode で包む */
export function renderAt(path: string, { strict = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const app = (
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
  render(strict ? <StrictMode>{app}</StrictMode> : app);
  return router;
}
