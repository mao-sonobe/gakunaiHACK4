// プラットフォームへの送信。Cookie は使わない（docs/04_api.md）
import type { WidgetConfig } from "./config";
import type { BehaviorEvent } from "./tracker/queue";

export type ReviewInfo = { id: string; project_title: string; pin_count: number; return_url: string };
export type SessionResult = { tracking: boolean; review: ReviewInfo | null };
export type PinInput = {
  review_id: string;
  page_url: string;
  selector: string;
  el_ratio: [number, number];
  page_xy: [number, number];
  viewport: [number, number];
  scroll_xy: [number, number];
  comment: string;
};

export function createApi(cfg: WidgetConfig, token: string | null) {
  const post = async (path: string, body: object) => {
    const res = await fetch(cfg.apiBase + path, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ widget_key: cfg.key, review_token: token ?? "", ...body }),
    });
    const json = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error?.message ?? `HTTP ${res.status}`);
    return json;
  };
  return {
    session: async (sessionUid: string): Promise<SessionResult> =>
      (
        await post("/widget/session", {
          session_uid: sessionUid,
          page_path: location.pathname,
          viewport: [innerWidth, innerHeight],
          device_type: innerWidth < 768 ? "mobile" : "desktop",
          consent: "unknown",
        })
      ).data,
    /** 行動ログ。ページを離れるときは sendBeacon（text/plain なのでプリフライトなし） */
    events: async (sessionUid: string, events: BehaviorEvent[], beacon: boolean) => {
      const body = JSON.stringify({
        widget_key: cfg.key,
        review_token: token ?? "",
        session_uid: sessionUid,
        viewport: [innerWidth, innerHeight],
        device_type: innerWidth < 768 ? "mobile" : "desktop",
        events,
      });
      if (beacon && navigator.sendBeacon?.(cfg.apiBase + "/widget/events", new Blob([body], { type: "text/plain" }))) return;
      const res = await fetch(cfg.apiBase + "/widget/events", { method: "POST", mode: "cors", credentials: "omit", keepalive: body.length < 60000, headers: { "Content-Type": "text/plain" }, body });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    },
    createPin: async (pin: PinInput): Promise<string> => (await post("/widget/pins", pin)).id,
    uploadShot: async (pinId: string, blob: Blob) => {
      const form = new FormData();
      form.append("widget_key", cfg.key);
      form.append("review_token", token ?? "");
      form.append("image", blob, "shot.jpg");
      const res = await fetch(`${cfg.apiBase}/widget/pins/${pinId}/screenshot`, {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        body: form,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    },
  };
}
export type Api = ReturnType<typeof createApi>;
