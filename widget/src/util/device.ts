export type DeviceType = "mobile" | "tablet" | "desktop";

/** 端末の種類。タッチの端末は画面の短い辺、それ以外はウィンドウの幅で分ける */
export function deviceType(): DeviceType {
  if (window.matchMedia?.("(pointer: coarse)").matches) return Math.min(screen.width, screen.height) < 600 ? "mobile" : "tablet";
  return innerWidth < 768 ? "mobile" : "desktop";
}
