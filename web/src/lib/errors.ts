import { ApiError } from "../api/client";

/** フォームの上に出す文。項目ごとのエラーがあるときは、まとめの一文にする */
export function formMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof ApiError) {
    if (error.code === "validation_failed") return "入力内容を確認してください";
    if (error.code === "rate_limited" && error.retryAfterSec) {
      const min = Math.ceil(error.retryAfterSec / 60);
      return `試した回数が多すぎます。${min}分ほどたってからお試しください`;
    }
    return error.message;
  }
  return "思わぬエラーが起きました。時間をおいてお試しください";
}

/** 項目ごとのエラー（サーバーの fields） */
export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiError ? error.fields : {};
}
