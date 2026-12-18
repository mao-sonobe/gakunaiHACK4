import { forwardRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { WriterPin } from "../../api/types";
import { Icon } from "../../components/Icon";

/**
 * S-19 小窓の、付箋の束・型・貼った付箋の山（docs/05_screens.md の S-19「付箋の束と型」）。
 * 束から1枚はがして型に入れて書き、貼ると右下の山に積む
 */

/** 動きを減らす設定のときは、飛ばさずにすぐ終える */
function still(win: Window | null): boolean {
  return !win || !!win.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 付箋が1枚、from から to へ飛んでいく動き。小窓の中でも動くよう、渡した document に紙を足す。
 * 終わったら紙を消す
 */
export function flyNote(doc: Document, from: DOMRect, to: DOMRect): Promise<void> {
  const win = doc.defaultView;
  const paper = doc.createElement("div");
  if (still(win) || typeof paper.animate !== "function" || from.width === 0 || to.width === 0) {
    return Promise.resolve();
  }
  paper.className = "paper pointer-events-none fixed z-50";
  paper.setAttribute("aria-hidden", "true");
  Object.assign(paper.style, {
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    transformOrigin: "0 0",
  });
  const sheet = doc.createElement("div");
  sheet.className = "paper-sheet h-full w-full";
  paper.appendChild(sheet);
  doc.body.appendChild(paper);
  const dx = to.left - from.left;
  const dy = to.top - from.top;
  const sx = to.width / from.width;
  const sy = to.height / from.height;
  const anim = paper.animate(
    [
      { transform: "translate(0, 0) rotate(-8deg)" },
      {
        transform: `translate(${dx * 0.45}px, ${dy * 0.45 - 28}px) rotate(5deg) scale(${(1 + sx) / 2}, ${(1 + sy) / 2})`,
        offset: 0.55,
      },
      { transform: `translate(${dx}px, ${dy}px) rotate(0deg) scale(${sx}, ${sy})` },
    ],
    { duration: 480, easing: "cubic-bezier(.2,.8,.2,1)" },
  );
  return anim.finished.then(
    () => paper.remove(),
    () => paper.remove(),
  );
}

interface DeckProps {
  onPick: () => void;
  onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  /** まだ1枚も貼っていないとき、束を小さく揺らして、つまめることを伝える */
  hint: boolean;
}

/** まだ何も書いていない付箋の束。押すと作品全体への付箋、作品の画面へドラッグするとその場所に貼る */
export const NoteDeck = forwardRef<HTMLButtonElement, DeckProps>(function NoteDeck(
  { onPick, onPointerDown, hint },
  ref,
) {
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        ref={ref}
        type="button"
        aria-label="付箋を書く"
        title="押すと作品全体への付箋、作品の画面へドラッグするとその場所に貼れます"
        onClick={onPick}
        onPointerDown={onPointerDown}
        onDragStart={(e) => e.preventDefault()}
        style={{ touchAction: "none" }}
        className={`relative h-[58px] w-[76px] cursor-grab active:cursor-grabbing ${hint ? "deck-hint" : ""}`}
      >
        {/* 下の2枚は少しずらして重ね、束に見せる */}
        <span
          aria-hidden="true"
          className="paper absolute inset-0 translate-x-[7px] translate-y-[6px] rotate-[6deg]"
        >
          <span className="paper-sheet block h-full w-full opacity-80" />
        </span>
        <span
          aria-hidden="true"
          className="paper absolute inset-0 -translate-x-[4px] translate-y-[3px] -rotate-[5deg]"
        >
          <span className="paper-sheet block h-full w-full opacity-90" />
        </span>
        <span aria-hidden="true" className="paper absolute inset-0 -rotate-[1deg]">
          <span className="paper-sheet flex h-full w-full items-center justify-center text-ink">
            <Icon name="plus" size={22} />
          </span>
        </span>
      </button>
      <span className="text-[11px] text-gray-600">付箋の束</span>
    </div>
  );
});

interface SlotProps {
  /** 書いている付箋。なければ点線の型だけを出す */
  children?: ReactNode;
  /** 作品の画面が映っているか */
  live: boolean;
  onPick: () => void;
  /** 束からつまんだ付箋が上に来ている */
  over: boolean;
  /** 型の中の小さな説明。渡さなければ、小窓の言い方にする */
  hint?: string;
}

/** 束からはがした付箋が入る、点線の型。何も入っていないときは、押すと作品全体への付箋を書ける */
export const NoteSlot = forwardRef<HTMLDivElement, SlotProps>(function NoteSlot(
  { children, live, onPick, over, hint },
  ref,
) {
  return (
    <div ref={ref} className="flex min-h-[148px] w-72 max-w-full self-center">
      {children ?? (
        <button
          type="button"
          onClick={onPick}
          className={`flex w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed px-4 text-center transition-colors ${
            over ? "border-ink bg-note-light" : "border-note bg-white hover:bg-note-light"
          }`}
        >
          <span className="font-bold">作品全体について書く</span>
          <span className="text-hint text-gray-600">
            {hint ??
              (live
                ? "場所を決めるときは、上の画面を押すか、下の束からドラッグします"
                : "画面を共有すると、場所を決めて貼れます")}
          </span>
        </button>
      )}
    </div>
  );
});

interface PileProps {
  pins: WriterPin[];
  onClick: () => void;
}

/** 貼った付箋の山。新しいものほど上に積む。押すと、まとめて見直して送る画面へ */
export const NotePile = forwardRef<HTMLButtonElement, PileProps>(function NotePile(
  { pins, onClick },
  ref,
) {
  const n = pins.length;
  const top = pins[n - 1];
  // 下に重ねる紙は2枚まで。枚数が増えるほど厚く見せる
  const under = Math.min(n - 1, 2);
  return (
    <div className="flex flex-col items-center gap-1">
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        aria-label={`付箋${n}枚を見直して送る`}
        title="見直して送る"
        className="relative h-[58px] w-[132px]"
      >
        {n === 0 ? (
          <span className="flex h-full w-full items-center justify-center rounded-md border-2 border-dashed border-gray-300 text-[11px] text-gray-500">
            貼った付箋が積まれます
          </span>
        ) : (
          <span key={n} aria-hidden="true" className="pile-bump absolute inset-0">
            {Array.from({ length: under }, (_, i) => (
              <span
                key={i}
                className="paper absolute inset-0"
                style={{
                  transform: `translate(${(under - i) * 3}px, ${(under - i) * 3}px) rotate(${i % 2 ? 3 : -3}deg)`,
                }}
              >
                <span className="paper-sheet block h-full w-full" />
              </span>
            ))}
            <span className="paper absolute inset-0">
              <span className="paper-sheet flex h-full w-full items-start px-2.5 py-2 text-left">
                <span className="line-clamp-2 text-[11px] font-medium leading-[15px]">
                  {top?.comment}
                </span>
              </span>
            </span>
          </span>
        )}
        <span
          aria-hidden="true"
          className="absolute -right-3 -top-3 flex h-9 w-9 items-center justify-center rounded-full bg-brand text-white shadow ring-2 ring-white"
        >
          <Icon name="send" size={16} />
          {n > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-note px-1 text-[11px] font-bold leading-none text-ink ring-2 ring-white">
              {n}
            </span>
          )}
        </span>
      </button>
      <span className="text-[11px] text-gray-600">見直して送る</span>
    </div>
  );
});
