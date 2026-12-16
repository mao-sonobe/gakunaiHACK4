// 記録・撮影してはいけない要素の判定（docs/06_widget.md の5.2）
export function isIgnored(el: Element | null): boolean {
  return !!el?.closest("[data-fbp-ignore]");
}

export function isTextEntry(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return !["button", "submit", "reset", "checkbox", "radio", "range", "color", "image"].includes(el.type);
  return (el as HTMLElement).isContentEditable === true;
}
