// APIクライアント（docs/04_api.md の1章）
// 成功は {"data": ...}、失敗は {"error": {code, message, fields}}。
// 状態を変えるリクエストには X-CSRF-Token を付ける。トークンは GET /auth/me などで受け取る。

export type ApiErrorCode =
  | "bad_request"
  | "unauthenticated"
  | "forbidden"
  | "csrf_failed"
  | "not_found"
  | "conflict"
  | "validation_failed"
  | "locked"
  | "rate_limited"
  | "server_error"
  | "ai_unavailable"
  | "network_error";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly fields: Record<string, string> = {},
    public readonly retryAfterSec: number | null = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export type ApiResult<T> = {
  data: T;
  meta?: { next_cursor?: string | null; [key: string]: unknown };
};

const BASE = "/api";
let csrfToken: string | null = null;

/** 認証まわりのレスポンスに入っている csrf_token を覚えておく */
export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

async function ensureCsrfToken(): Promise<string> {
  if (csrfToken === null) {
    const res = await send<{ csrf_token: string }>("GET", "/auth/me");
    csrfToken = res.data.csrf_token;
  }
  return csrfToken;
}

async function send<T>(method: string, path: string, body?: unknown): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { Accept: "application/json" };
  // 画像を送るとき（FormData）は、区切りの文字列が要るので、Content-Typeをブラウザに任せる
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) {
    headers["Content-Type"] = "application/json; charset=utf-8";
  }
  if (STATE_CHANGING.has(method)) {
    headers["X-CSRF-Token"] = await ensureCsrfToken();
  }

  let res: Response;
  try {
    res = await fetch(BASE + path, {
      method,
      headers,
      credentials: "same-origin",
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(
      0,
      "network_error",
      "サーバーにつながりませんでした。通信の状態を確かめてください",
    );
  }

  if (res.status === 204) {
    return { data: undefined as T };
  }

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = json?.error;
    const retryAfter = res.headers.get("Retry-After");
    throw new ApiError(
      res.status,
      (e?.code as ApiErrorCode) ?? "server_error",
      e?.message ?? "サーバーでエラーが起きました。時間をおいてお試しください",
      e?.fields ?? {},
      retryAfter === null ? null : Number(retryAfter),
    );
  }
  return json as ApiResult<T>;
}

/** CSRFトークンが古くなったとき（csrf_failed）は1回だけ取り直してやり直す */
async function sendWithCsrfRetry<T>(
  method: string,
  path: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  try {
    return await send<T>(method, path, body);
  } catch (e) {
    if (e instanceof ApiError && e.code === "csrf_failed") {
      setCsrfToken(null);
      return send<T>(method, path, body);
    }
    throw e;
  }
}

export const api = {
  get: <T>(path: string) => send<T>("GET", path),
  post: <T>(path: string, body: unknown = {}) => sendWithCsrfRetry<T>("POST", path, body),
  patch: <T>(path: string, body: unknown) => sendWithCsrfRetry<T>("PATCH", path, body),
  put: <T>(path: string, body: unknown = {}) => sendWithCsrfRetry<T>("PUT", path, body),
  delete: <T>(path: string) => sendWithCsrfRetry<T>("DELETE", path),
};

/** クエリ文字列を作る。配列は同じ名前を繰り返す（tag=react&tag=php） */
export function toQuery(params: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    for (const v of Array.isArray(value) ? value : [value]) q.append(key, v);
  }
  const s = q.toString();
  return s === "" ? "" : `?${s}`;
}
