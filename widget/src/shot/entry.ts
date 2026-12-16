// widget-shot.js：付箋を貼るときだけ読み込む。見えている範囲を撮り、幅1280pxまでのJPEGにする
import html2canvas from "html2canvas";
import { isTextEntry } from "../util/privacy";

/** 撮る範囲。ページの中の位置と、付箋を貼ったときの画面の大きさ */
export type ShotArea = { scroll_xy: [number, number]; viewport: [number, number] };

declare global {
  interface Window { __FBP_SHOT__?: (area: ShotArea) => Promise<Blob>; }
}

window.__FBP_SHOT__ = async ({ scroll_xy: [x, y], viewport: [width, height] }) => {
  const canvas = await html2canvas(document.body, {
    x,
    y,
    width,
    height,
    windowWidth: innerWidth,
    windowHeight: innerHeight,
    logging: false,
    useCORS: true,
    // 作品の画像1枚の読み込みは2秒まで。読めない画像は飛ばして撮る
    imageTimeout: 2000,
    scale: Math.min(1, 1280 / width),
    ignoreElements: (el) => el.tagName === "FBP-WIDGET",
    onclone: (doc) => {
      // 入力欄の中身は ● にし、data-fbp-ignoreは灰色で塗る（docs/06_widget.mdの6.2）
      doc.querySelectorAll("input, textarea, select, [contenteditable]").forEach((el) => {
        if (!isTextEntry(el)) return;
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) el.value = el.value ? "●".repeat(Math.min(el.value.length, 12)) : "";
        else if (el.tagName === "SELECT") el.querySelectorAll("option").forEach((o) => (o.textContent = "●●●"));
        else if ((el as HTMLElement).isContentEditable) (el as HTMLElement).textContent = "●●●";
      });
      doc.querySelectorAll<HTMLElement>("[data-fbp-ignore]").forEach((el) => {
        el.style.background = "#9aa5b1";
        el.style.color = "transparent";
        el.querySelectorAll<HTMLElement>("*").forEach((c) => (c.style.visibility = "hidden"));
      });
    },
  });
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", 0.7),
  );
};
