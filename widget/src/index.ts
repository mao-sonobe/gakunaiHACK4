// widget.js の入口。エラーは作品に出さず console.debug にだけ出す（docs/06_widget.md の4章）
import { createApi } from "./api";
import { readConfig } from "./config";
import { mountReviewBar } from "./review/bar";
import { sessionUid, takeReviewToken } from "./session";
import { createShell } from "./ui/shadow";

declare global {
  interface Window { __FBP__?: { version: string }; }
}

const script = document.currentScript as HTMLScriptElement | null;
// レビュー用のトークンは、読み込んだらすぐURLから消す（待つあいだに履歴や送信元として漏れないように）
const token = window.__FBP__ ? null : takeReviewToken();

async function boot() {
  if (window.__FBP__) return;
  window.__FBP__ = { version: "0.1.0-poc" };
  const cfg = readConfig(script);
  if (!cfg) return;
  const api = createApi(cfg, token);
  const { review } = await api.session(sessionUid());
  if (review) mountReviewBar(createShell(), review, api, cfg.scriptBase);
}

const idle = (fn: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 1));
idle(() => {
  boot().catch((e) => console.debug("[fbp] widget error", e));
});
