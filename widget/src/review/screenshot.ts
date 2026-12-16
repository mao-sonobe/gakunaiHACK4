// widget-shot.js を遅れて読み込んで撮る。10秒を超えたら諦める（docs/06_widget.md の6.1）
const TIMEOUT_MS = 10000;
let loading: Promise<void> | null = null;

function loadShot(base: string): Promise<void> {
  if (window.__FBP_SHOT__) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = base + "widget-shot.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error("widget-shot.js load failed")); };
    document.head.appendChild(s);
  });
  return loading;
}

export async function takeScreenshot(base: string): Promise<Blob | null> {
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), TIMEOUT_MS));
  const shot = (async () => {
    await loadShot(base);
    return window.__FBP_SHOT__ ? window.__FBP_SHOT__() : null;
  })();
  try {
    return await Promise.race([shot, timeout]);
  } catch (e) {
    console.debug("[fbp] screenshot failed", e);
    return null;
  }
}

/** 読み込みだけ先に始めておく（付箋モードに入ったとき） */
export function preloadShot(base: string): void {
  loadShot(base).catch(() => undefined);
}
