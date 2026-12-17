// 行動ログ（docs/06_widget.mdの5章）：画面遷移、クリック・タップ、スクロール、離脱。入力の中身とキー入力は取らない
import { selectorFor } from "../review/selector";
import { isIgnored } from "../util/privacy";
import type { Queue } from "./queue";

const DEPTHS = [25, 50, 75, 100];

/** パスだけ。クエリとハッシュは取らない */
export const currentPath = () => location.pathname || "/";

export function startTracker(queue: Queue, host: HTMLElement | null, opts: { spa: boolean } = { spa: true }): () => void {
  let path = currentPath();
  let enteredAt = Date.now();
  let reached = new Set<number>();
  let away = false;
  const now = () => Date.now();

  const pageview = () => queue.push({ t: "pageview", path, at: now() });
  const leave = () => queue.push({ t: "leave", path, dur: now() - enteredAt, at: now() });

  const onRoute = () => {
    const next = currentPath();
    if (next === path) return;
    if (!away) leave();
    path = next;
    enteredAt = now();
    reached = new Set();
    pageview();
  };

  const onPointer = (e: PointerEvent) => {
    const target = e.target as Element | null;
    if (!target || (host && e.composedPath().includes(host)) || isIgnored(target)) return;
    queue.push({
      t: "click",
      path,
      sel: selectorFor(target),
      x: Math.round((e.clientX / Math.max(1, innerWidth)) * 1000) / 1000,
      y: Math.round((e.clientY / Math.max(1, innerHeight)) * 1000) / 1000,
      at: now(),
    });
  };

  const onScroll = () => {
    const doc = document.documentElement;
    const max = doc.scrollHeight - innerHeight;
    const pct = max <= 0 ? 100 : ((scrollY + 0) / max) * 100;
    for (const d of DEPTHS) {
      if (pct >= d - 0.5 && !reached.has(d)) {
        reached.add(d);
        queue.push({ t: "scroll", path, depth: d, at: now() });
      }
    }
  };

  // タブを閉じるときはvisibilitychangeとpagehideの両方が起きる。次に見えるまで、leaveは1回だけ記録する
  const onHide = () => {
    if (away) return;
    leave();
    away = true;
    void queue.flush(true);
  };
  // 戻ってきたら、その時点から滞在時間を数え直す（pageviewは出し直さない）
  const onShow = () => {
    if (!away) return;
    away = false;
    enteredAt = now();
  };
  const onVisibility = () => (document.visibilityState === "hidden" ? onHide() : onShow());

  // SPAの画面遷移：pushStateとreplaceStateを包み、popstateとhashchangeも見る
  const restore: Array<() => void> = [];
  if (opts.spa) {
    for (const name of ["pushState", "replaceState"] as const) {
      const orig = history[name];
      history[name] = function (this: History, ...args: Parameters<History["pushState"]>) {
        const r = orig.apply(this, args);
        try { onRoute(); } catch { /* 作品を止めない */ }
        return r;
      } as History["pushState"];
      restore.push(() => { history[name] = orig; });
    }
    addEventListener("popstate", onRoute);
    addEventListener("hashchange", onRoute);
  }
  const passive = { capture: true, passive: true } as const;
  addEventListener("pointerdown", onPointer, passive);
  addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  addEventListener("pagehide", onHide);
  addEventListener("pageshow", onShow);

  pageview();
  onScroll();

  return () => {
    restore.forEach((f) => f());
    removeEventListener("popstate", onRoute);
    removeEventListener("hashchange", onRoute);
    removeEventListener("pointerdown", onPointer, passive);
    removeEventListener("scroll", onScroll);
    document.removeEventListener("visibilitychange", onVisibility);
    removeEventListener("pagehide", onHide);
    removeEventListener("pageshow", onShow);
  };
}
