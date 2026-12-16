// <script data-fbp-key="..."> の読み取り
export type WidgetConfig = {
  key: string;
  apiBase: string; // 例: https://<platform>/api
  scriptBase: string; // widget-shot.js を読む場所
  tracking: boolean; // data-fbp-tracking="off" で行動ログを取らない
  consentNone: boolean; // data-fbp-consent="none"：作品側で同意を取っているので表示しない
  spa: boolean; // data-fbp-spa="off" で画面遷移を拾わない
};

export function readConfig(script: HTMLScriptElement | null): WidgetConfig | null {
  if (!script) return null;
  const key = script.dataset.fbpKey;
  if (!key) return null;
  const src = new URL(script.src, location.href);
  const scriptBase = src.href.slice(0, src.href.lastIndexOf("/") + 1);
  const apiBase = script.dataset.fbpApi ?? `${src.origin}/api`;
  const d = script.dataset;
  return { key, apiBase, scriptBase, tracking: d.fbpTracking !== "off", consentNone: d.fbpConsent === "none", spa: d.fbpSpa !== "off" };
}
