import { useState } from "react";
import type { WriterPin } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { PlaceMark, StickyPaper } from "../../components/StickyPaper";
import { formMessage } from "../../lib/errors";
import { useOverlayPins } from "../overlay/useOverlayPins";
import { pinRatio, PinShot, placeLabel } from "./PinPlace";

/** from番目をto番目へ移した、新しい並び */
export function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

interface Props {
  reviewId: string;
  pins: WriterPin[];
  /** 送る前だけ、はがしたり並べ替えたりできる */
  editable: boolean;
  /** 小窓の中のように狭いところでは、写真を出さず1行ずつ並べる */
  compact?: boolean;
  /** 付箋をつまんで、作品の画面に落とせるようにする（S-19 の小窓）。つまむと番号つきの印になる */
  placeable?: boolean;
}

/** 付箋をつまんで作品の画面に落とすときに、渡す中身の種類 */
export const PIN_DRAG_TYPE = "application/x-gakunai-pin";

/** 貼った付箋を、番号つきの紙の付箋で並べる（S-09 付箋を見直して送る、S-19 の小窓） */
export function PinList({ reviewId, pins, editable, compact = false, placeable = false }: Props) {
  const { edit, remove, reorder } = useOverlayPins(reviewId);
  const [dragging, setDragging] = useState<number | null>(null);
  // 文を直している付箋と、書きかけの文
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const busy = remove.isPending || reorder.isPending || edit.isPending;
  const saveEdit = async () => {
    if (!editing || editing.text.trim() === "") return;
    try {
      await edit.mutateAsync({ id: editing.id, comment: editing.text });
      setEditing(null);
    } catch {
      // エラーは下に出す
    }
  };
  const sortable = editable && pins.length > 1;
  // 写真が1枚もなければ、写真の列を作らない
  const shots = !compact && pins.some((p) => p.screenshot_url);

  const moveTo = (from: number, to: number) => {
    if (from === to || to < 0 || to >= pins.length || busy) return;
    reorder.mutate(move(pins, from, to).map((p) => p.id));
  };

  return (
    <section aria-label={`貼った付箋（${pins.length}枚）`} className="flex flex-col">
      <ol className={`flex flex-col ${compact ? "gap-2" : "gap-4"}`}>
        {pins.map((pin, i) => {
          const at = pinRatio(pin);
          return (
            <li
              key={pin.id}
              draggable={editing === null && (sortable || (editable && placeable))}
              onDragStart={(e) => {
                setDragging(i);
                e.dataTransfer.effectAllowed = "move";
                if (placeable) {
                  e.dataTransfer.setData(PIN_DRAG_TYPE, pin.id);
                  // つまんだら、付箋の紙ではなく番号つきの小さな印を持たせる
                  const mark = e.currentTarget.querySelector<HTMLElement>("[data-drag-mark]");
                  if (mark) e.dataTransfer.setDragImage(mark, 11, 26);
                }
              }}
              onDragOver={(e) => dragging !== null && e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragging !== null) moveTo(dragging, i);
                setDragging(null);
              }}
              onDragEnd={() => setDragging(null)}
              className={`${sortable ? "cursor-grab" : ""} ${dragging === i ? "opacity-50" : ""} ${
                shots ? "grid gap-3 sm:grid-cols-[220px_minmax(0,1fr)] sm:items-start" : ""
              }`}
            >
              {placeable && (
                // つまんだときに持たせる印。画面の外に置いておく
                <span data-drag-mark aria-hidden="true" className="fixed -left-[999px] top-0">
                  <PlaceMark n={i + 1} size={26} />
                </span>
              )}
              {/* 写真のない付箋は、左を空けて紙だけを右にそろえる */}
              {shots &&
                (pin.screenshot_url ? (
                  <PinShot pin={pin} n={i + 1} className="order-2 sm:order-1" />
                ) : (
                  <span aria-hidden="true" className="hidden sm:block" />
                ))}
              <StickyPaper
                className="order-1 sm:order-2"
                sheetClassName={`flex items-start gap-3 ${compact ? "py-2.5 pl-3 pr-1" : "min-h-[92px] py-3.5 pl-4 pr-1.5"}`}
              >
                <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-ink px-1.5 text-[12px] font-bold leading-none text-white">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  {editing?.id === pin.id ? (
                    <form
                      noValidate
                      onSubmit={(e) => {
                        e.preventDefault();
                        void saveEdit();
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setEditing(null);
                        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void saveEdit();
                      }}
                      className="flex flex-col gap-2"
                    >
                      <textarea
                        autoFocus
                        aria-label={`付箋${i + 1}の文`}
                        maxLength={500}
                        rows={3}
                        value={editing.text}
                        onChange={(e) => setEditing({ id: pin.id, text: e.target.value })}
                        className="w-full resize-none rounded border border-black/20 bg-white/60 p-2 font-medium leading-6 focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={busy || editing.text.trim() === ""}
                          className="btn btn-ink min-h-9 px-3 text-sm"
                        >
                          直す
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="btn min-h-9 px-3 text-sm hover:bg-black/5"
                        >
                          やめる
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p
                      className={`whitespace-pre-wrap break-words font-medium ${compact ? "text-sm leading-[22px]" : "leading-6"}`}
                    >
                      {pin.comment}
                    </p>
                  )}
                  {!compact && (
                    <p className="paper-sub mt-1 flex flex-wrap gap-x-2 text-hint">
                      {pin.page_path !== "/" && <code className="font-mono">{pin.page_path}</code>}
                      {at && <span>{placeLabel(at)}</span>}
                    </p>
                  )}
                </div>
                {editable && (
                  <div className="flex shrink-0 flex-col items-center">
                    <button
                      type="button"
                      aria-label={`付箋${i + 1}の文を直す`}
                      title="文を直す"
                      disabled={busy || editing?.id === pin.id}
                      onClick={() => setEditing({ id: pin.id, text: pin.comment })}
                      className="flex h-10 w-10 items-center justify-center rounded-full text-[#4d4a45] hover:bg-white/50 disabled:opacity-50"
                    >
                      <Icon name="pen" size={17} />
                    </button>
                    <button
                      type="button"
                      aria-label={`付箋${i + 1}をはがす`}
                      title="はがす"
                      disabled={busy}
                      onClick={() => remove.mutate(pin.id)}
                      className="flex h-10 w-10 items-center justify-center rounded-full text-[#4d4a45] hover:bg-white/50 disabled:opacity-50"
                    >
                      <Icon name="trash" size={17} />
                    </button>
                    {i > 0 && (
                      // ドラッグできない、スマートフォンとキーボードのため
                      <button
                        type="button"
                        aria-label={`付箋${i + 1}を1つ上へ`}
                        disabled={busy}
                        onClick={() => moveTo(i, i - 1)}
                        className="sr-only rotate-180 focus:not-sr-only focus:flex focus:h-9 focus:w-9 focus:items-center focus:justify-center [@media(pointer:coarse)]:not-sr-only [@media(pointer:coarse)]:flex [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10 [@media(pointer:coarse)]:items-center [@media(pointer:coarse)]:justify-center"
                      >
                        <Icon name="chevronDown" />
                      </button>
                    )}
                  </div>
                )}
              </StickyPaper>
            </li>
          );
        })}
      </ol>
      <FormAlert
        message={formMessage(edit.error) ?? formMessage(remove.error) ?? formMessage(reorder.error)}
      />
    </section>
  );
}
