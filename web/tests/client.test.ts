import { describe, expect, it } from "vitest";
import { api, ApiError, setCsrfToken, toQuery } from "../src/api/client";
import { mockFetch } from "./helpers";

describe("api", () => {
  it("状態を変えるリクエストに CSRF トークンを付ける。なければ先に /auth/me で受け取る", async () => {
    const calls = mockFetch({
      "GET /auth/me": () => ({ status: 200, body: { data: { user: null, csrf_token: "abc" } } }),
      "POST /projects": () => ({ status: 201, body: { data: { slug: "x" } } }),
    });
    const res = await api.post<{ slug: string }>("/projects", { title: "x" });
    expect(res.data.slug).toBe("x");
    expect(calls.map((c) => c.key)).toEqual(["GET /auth/me", "POST /projects"]);
    const headers = calls[1].init?.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBe("abc");
  });

  it("GET には CSRF トークンを付けない", async () => {
    const calls = mockFetch({ "GET /tags": () => ({ status: 200, body: { data: [] } }) });
    await api.get("/tags");
    const headers = calls[0].init?.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBeUndefined();
  });

  it("エラーの code、message、fields を ApiError にする", async () => {
    setCsrfToken("t");
    mockFetch({
      "POST /auth/register": () => ({
        status: 422,
        body: {
          error: {
            code: "validation_failed",
            message: "入力内容を確認してください",
            fields: { email: "形式が正しくありません" },
          },
        },
      }),
    });
    const err = await api.post("/auth/register", {}).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(err.code).toBe("validation_failed");
    expect(err.fields.email).toBe("形式が正しくありません");
  });

  it("csrf_failed のときはトークンを取り直して1回だけやり直す", async () => {
    setCsrfToken("old");
    let n = 0;
    const calls = mockFetch({
      "GET /auth/me": () => ({ status: 200, body: { data: { user: null, csrf_token: "new" } } }),
      "POST /auth/logout": () =>
        ++n === 1
          ? { status: 403, body: { error: { code: "csrf_failed", message: "x" } } }
          : { status: 204 },
    });
    await api.post("/auth/logout");
    expect(calls.map((c) => c.key)).toEqual([
      "POST /auth/logout",
      "GET /auth/me",
      "POST /auth/logout",
    ]);
    expect((calls[2].init?.headers as Record<string, string>)["X-CSRF-Token"]).toBe("new");
  });
});

describe("toQuery", () => {
  it("空の値は省き、配列は同じ名前を繰り返す", () => {
    expect(toQuery({ sort: "new", q: "", tag: ["react", "php"], origin: undefined })).toBe(
      "?sort=new&tag=react&tag=php",
    );
    expect(toQuery({})).toBe("");
  });
});
