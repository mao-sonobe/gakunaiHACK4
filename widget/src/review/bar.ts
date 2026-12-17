// レビューバー（W-02）：作品名、貼った付箋の数、「付箋を貼る」「レビューを仕上げる」「最小化」
import type { Api, ReviewInfo } from "../api";
import { h, type Shell } from "../ui/shadow";
import { startPinMode } from "./pinMode";
import { preloadShot, takeScreenshot } from "./screenshot";

export function mountReviewBar(shell: Shell, review: ReviewInfo, api: Api, scriptBase: string): void {
  let count = review.pin_count;
  let exitPin: (() => void) | null = null;
  // 送信中のスクリーンショット。送り終える前にページを離れると届かないため（#2の試作で分かった）
  const pending = new Set<Promise<unknown>>();
  window.addEventListener("beforeunload", (e) => {
    if (pending.size === 0) return;
    e.preventDefault();
    e.returnValue = "";
  });

  const countEl = h("span", { className: "count" });
  const render = () => (countEl.textContent = pending.size > 0 ? `付箋${count}枚（送信中…）` : `付箋${count}枚`);
  render();
  const pinBtn = h("button", { className: "btn primary", textContent: "付箋を貼る", type: "button" });
  const finish = h("button", { className: "btn", textContent: "レビューを仕上げる", type: "button" });
  const min = h("button", { className: "btn", textContent: "－", type: "button", title: "小さくする" });
  min.setAttribute("aria-label", "レビューバーを小さくする");
  const restore = h("button", { className: "btn restore", textContent: "✎", type: "button", title: "レビューバーを開く" });
  restore.setAttribute("aria-label", "レビューバーを開く");
  const bar = h("div", { className: "bar" }, [h("span", { className: "title", textContent: review.project_title }), countEl, pinBtn, finish, min, restore]);
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "レビュー");
  shell.layer.append(bar);

  pinBtn.addEventListener("click", () => {
    if (exitPin) { exitPin(); return; }
    preloadShot(scriptBase);
    pinBtn.textContent = "付箋モードを終える";
    exitPin = startPinMode(shell, {
      nextNumber: () => count + 1,
      save: async (draft, comment) => {
        const id = await api.createPin({ review_id: review.id, page_url: location.origin + location.pathname, comment, ...draft });
        count += 1;
        render();
        const job = takeScreenshot(scriptBase, draft)
          .then((blob) => (blob ? api.uploadShot(id, blob) : undefined))
          .catch((e) => console.debug("[fbp] upload failed", e))
          .finally(() => {
            pending.delete(job);
            render();
          });
        pending.add(job);
        render();
      },
      onExit: () => {
        exitPin = null;
        pinBtn.textContent = "付箋を貼る";
      },
    });
  });
  finish.addEventListener("click", async () => {
    if (pending.size > 0) {
      finish.textContent = "送信中…";
      await Promise.allSettled([...pending]);
      finish.textContent = "レビューを仕上げる";
    }
    window.open(review.return_url, "_blank", "noopener");
  });
  min.addEventListener("click", () => bar.classList.add("min"));
  restore.addEventListener("click", () => bar.classList.remove("min"));
}
