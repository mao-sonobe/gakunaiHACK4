// 同意表示（W-01）：初めて開いたとき画面の下に小さく出す。「記録しない」はそのブラウザで覚える（localStorage）
import { h, type Shell } from "./ui/shadow";

const KEY = "__fbp_consent";
export type Consent = "granted" | "denied" | "unknown";

export function readConsent(): Consent {
  try {
    const v = localStorage.getItem(KEY);
    return v === "granted" || v === "denied" ? v : "unknown";
  } catch {
    return "unknown";
  }
}

export function saveConsent(v: "granted" | "denied"): void {
  try { localStorage.setItem(KEY, v); } catch { /* 保存できなくても動きは止めない */ }
}

export function askConsent(shell: Shell, onAnswer: (v: "granted" | "denied") => void): void {
  const ok = h("button", { className: "btn primary", textContent: "OK", type: "button" });
  const no = h("button", { className: "btn", textContent: "記録しない", type: "button" });
  const text = h("p", { textContent: "この作品は、改善のために画面の操作（どこを押したか、どこまで見たか）を記録しています。記録を見られるのは、作品の作者と運営だけです。入力した文字は記録しません。" });
  const box = h("div", { className: "consent" }, [text, h("div", { className: "row" }, [no, ok])]);
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "操作の記録について");
  shell.layer.append(box);
  const answer = (v: "granted" | "denied") => {
    saveConsent(v);
    box.remove();
    onAnswer(v);
  };
  ok.addEventListener("click", () => answer("granted"));
  no.addEventListener("click", () => answer("denied"));
}
