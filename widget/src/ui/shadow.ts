// ウィジェットの土台。Shadow DOM の中に描き、作品の CSS と混ざらないようにする
import css from "./styles.css";

export type Shell = { host: HTMLElement; root: ShadowRoot; layer: HTMLElement };

export function createShell(): Shell {
  const host = document.createElement("fbp-widget");
  host.setAttribute("data-fbp-ignore", "");
  host.style.cssText = "all:initial;position:absolute;top:0;left:0;width:0;height:0;z-index:2147483000;";
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  const layer = document.createElement("div");
  layer.className = "layer";
  root.append(style, layer);
  document.documentElement.appendChild(host);
  return { host, root, layer };
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { className?: string } = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
}
