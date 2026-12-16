// <script data-fbp-key="..."> の読み取り
export type WidgetConfig = {
  key: string;
  apiBase: string; // 例: https://<platform>/api
  scriptBase: string; // widget-shot.js を読む場所
};

export function readConfig(script: HTMLScriptElement | null): WidgetConfig | null {
  if (!script) return null;
  const key = script.dataset.fbpKey;
  if (!key) return null;
  const src = new URL(script.src, location.href);
  const scriptBase = src.href.slice(0, src.href.lastIndexOf("/") + 1);
  const apiBase = script.dataset.fbpApi ?? `${src.origin}/api`;
  return { key, apiBase, scriptBase };
}
