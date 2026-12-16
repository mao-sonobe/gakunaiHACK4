// widget.js の入口。エラーは作品に出さず console.debug にだけ出す（docs/06_widget.md の4章）
import { createApi } from "./api";
import { readConfig } from "./config";
import { askConsent, readConsent } from "./consent";
import { mountReviewBar } from "./review/bar";
import { sessionUid, takeReviewToken } from "./session";
import { startTracker } from "./tracker";
import { createQueue } from "./tracker/queue";
import { createShell, type Shell } from "./ui/shadow";

declare global {
  interface Window { __FBP__?: { version: string }; }
}

const script = document.currentScript as HTMLScriptElement | null;
// レビュー用のトークンは、読み込んだらすぐURLから消す（待つあいだに履歴や送信元として漏れないように）
const token = window.__FBP__ ? null : takeReviewToken();
const COUNT_KEY = "__fbp_sent";

function sentSoFar(): number {
  try { return Number(sessionStorage.getItem(COUNT_KEY)) || 0; } catch { return 0; }
}

async function boot() {
  if (window.__FBP__) return;
  window.__FBP__ = { version: "0.3.0" };
  const cfg = readConfig(script);
  if (!cfg) return;
  const api = createApi(cfg, token);
  const uid = sessionUid();
  const { review, tracking } = await api.session(uid);
  let shell: Shell | null = null;
  const getShell = () => (shell ??= createShell());
  if (review) mountReviewBar(getShell(), review, api, cfg.scriptBase);

  if (!tracking || !cfg.tracking) return;
  const start = () => {
    const queue = createQueue((events, beacon) => api.events(uid, events, beacon), sentSoFar(), (n) => {
      try { sessionStorage.setItem(COUNT_KEY, String(n)); } catch { /* 数えられなくても動く */ }
    });
    startTracker(queue, shell?.host ?? null, { spa: cfg.spa });
  };
  // レビュー中の人は、レビューを始めるときにプラットフォームで同意を取っている（W-01）
  const consent = readConsent();
  if (review || cfg.consentNone || consent === "granted") start();
  else if (consent === "unknown") askConsent(getShell(), (v) => { if (v === "granted") start(); });
}

const idle = (fn: () => void) => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 1));
idle(() => {
  boot().catch((e) => console.debug("[fbp] widget error", e));
});
