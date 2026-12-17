// 付箋モード（W-03）。作品の操作は横取りして止め、クリックした場所に付箋を置く
import { h, type Shell } from "../ui/shadow";
import { selectorFor } from "./selector";

export type PinDraft = {
  selector: string;
  el_ratio: [number, number];
  page_xy: [number, number];
  viewport: [number, number];
  scroll_xy: [number, number];
};
type Handlers = {
  nextNumber: () => number;
  /** 付箋の保存が終わったら解決する（スクリーンショットは待たない） */
  save: (draft: PinDraft, comment: string) => Promise<void>;
  onExit: () => void;
};

const COMMENT_MAX = 500;
const round = (n: number) => Math.round(n * 100000) / 100000;

export function startPinMode(shell: Shell, handlers: Handlers): () => void {
  const isOurs = (e: Event) => e.composedPath().includes(shell.host);
  const outline = h("div", { className: "outline" });
  const hint = h("div", { className: "hint", textContent: "付箋を貼りたい場所をクリックしてください（Escでやめる）" });
  shell.layer.append(outline, hint);
  const prevCursor = document.documentElement.style.cursor;
  document.documentElement.style.cursor = "crosshair";
  let note: HTMLElement | null = null;

  const targetAt = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y);
    return el && el !== shell.host ? el : null;
  };
  const onMove = (e: PointerEvent) => {
    if (note || isOurs(e)) { outline.style.display = "none"; return; }
    const el = targetAt(e.clientX, e.clientY);
    if (!el) return;
    const r = el.getBoundingClientRect();
    Object.assign(outline.style, { display: "block", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  };
  const block = (e: Event) => {
    if (isOurs(e)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  const onClick = (e: MouseEvent) => {
    if (isOurs(e)) return;
    block(e);
    if (note) return;
    const el = targetAt(e.clientX, e.clientY);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const draft: PinDraft = {
      selector: selectorFor(el),
      el_ratio: [round((e.clientX - r.left) / (r.width || 1)), round((e.clientY - r.top) / (r.height || 1))],
      page_xy: [Math.round(e.clientX + scrollX), Math.round(e.clientY + scrollY)],
      viewport: [innerWidth, innerHeight],
      scroll_xy: [Math.round(scrollX), Math.round(scrollY)],
    };
    outline.style.display = "none";
    openNote(draft);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.stopPropagation(); exit(); }
  };

  function openNote(draft: PinDraft) {
    const n = handlers.nextNumber();
    const [x, y] = draft.page_xy;
    const dot = h("div", { className: "dot", textContent: String(n) });
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    const textarea = h("textarea", { maxLength: COMMENT_MAX, placeholder: "気づいたことを書いてください" });
    textarea.setAttribute("aria-label", `付箋${n}のコメント`);
    const len = h("span", { className: "len", textContent: `0/${COMMENT_MAX}` });
    const err = h("div", { className: "err" });
    const cancel = h("button", { className: "btn", textContent: "やめる", type: "button" });
    const save = h("button", { className: "btn primary", textContent: "保存", type: "button" });
    note = h("div", { className: "note" }, [textarea, err, h("div", { className: "row" }, [len, h("span", {}, [cancel, " ", save])])]);
    const left = Math.min(x + 20, scrollX + innerWidth - 296);
    note.style.left = `${Math.max(scrollX + 8, left)}px`;
    note.style.top = `${y + 20}px`;
    shell.layer.append(dot, note);
    textarea.focus();
    textarea.addEventListener("input", () => (len.textContent = `${textarea.value.length}/${COMMENT_MAX}`));
    const close = (keepDot: boolean) => {
      note?.remove();
      note = null;
      if (!keepDot) dot.remove();
    };
    cancel.addEventListener("click", () => close(false));
    save.addEventListener("click", async () => {
      const comment = textarea.value.trim();
      if (!comment) { err.textContent = "コメントを書いてください"; return; }
      save.disabled = cancel.disabled = true;
      save.textContent = "保存中…";
      err.textContent = "";
      try {
        await handlers.save(draft, comment);
        close(true);
      } catch (e) {
        // 書いたコメントを失わないよう、入力欄は残してもう一度保存できるようにする
        err.textContent = `付箋を保存できませんでした：${(e as Error).message}`;
        save.disabled = cancel.disabled = false;
        save.textContent = "保存";
      }
    });
  }

  const opts = { capture: true } as const;
  window.addEventListener("pointermove", onMove, { capture: true, passive: true });
  for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend"]) window.addEventListener(t, block, opts);
  window.addEventListener("click", onClick, opts);
  window.addEventListener("keydown", onKey, opts);

  function exit() {
    window.removeEventListener("pointermove", onMove, opts);
    for (const t of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend"]) window.removeEventListener(t, block, opts);
    window.removeEventListener("click", onClick, opts);
    window.removeEventListener("keydown", onKey, opts);
    document.documentElement.style.cursor = prevCursor;
    outline.remove();
    hint.remove();
    note?.remove();
    handlers.onExit();
  }
  return exit;
}
