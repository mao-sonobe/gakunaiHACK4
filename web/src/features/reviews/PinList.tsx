import { useState } from "react";
import type { WriterPin } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { PinNumber } from "../../components/Thumbnail";
import { formMessage } from "../../lib/errors";
import { useOverlayPins } from "../overlay/useOverlayPins";
import { PinPlace } from "./PinPlace";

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
  /** 提出する前だけ、はがしたり並べ替えたりできる */
  editable: boolean;
}

/** レビューの入力の横に出す、貼った付箋（S-09） */
export function PinList({ reviewId, pins, editable }: Props) {
  const { remove, reorder } = useOverlayPins(reviewId);
  const [dragging, setDragging] = useState<number | null>(null);
  const busy = remove.isPending || reorder.isPending;
  const sortable = editable && pins.length > 1;

  const moveTo = (from: number, to: number) => {
    if (from === to || to < 0 || to >= pins.length || busy) return;
    reorder.mutate(move(pins, from, to).map((p) => p.id));
  };

  return (
    <section aria-label={`貼った付箋（${pins.length}枚）`} className="flex flex-col">
      <h2 className="flex items-center justify-between font-bold leading-[25px]">
        貼った付箋
        <span className="text-hint text-gray-600">
          {pins.length}枚
          {sortable && (
            <span className="hidden [@media(pointer:fine)]:inline">・ドラッグで並べ替え</span>
          )}
        </span>
      </h2>
      <ol className="mt-[9px] flex flex-col gap-2">
        {pins.map((pin, i) => (
          <li
            key={pin.id}
            draggable={sortable}
            onDragStart={(e) => {
              setDragging(i);
              e.dataTransfer.effectAllowed = "move";
            }}
            onDragOver={(e) => dragging !== null && e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging !== null) moveTo(dragging, i);
              setDragging(null);
            }}
            onDragEnd={() => setDragging(null)}
            className={`group flex min-h-[81px] items-start gap-2.5 rounded-lg bg-note-pale pb-2 pl-2.5 pr-[9px] pt-[9px] ${
              sortable ? "cursor-grab" : ""
            } ${dragging === i ? "opacity-50" : ""}`}
          >
            <PinNumber n={i + 1} />
            <div className="min-w-0 flex-1">
              <code className="block truncate font-mono text-[13px] font-normal leading-5 text-gray-600">
                {pin.page_path}
              </code>
              <p className="whitespace-pre-wrap break-words text-sm leading-[22px]">
                {pin.comment}
              </p>
              <PinPlace pin={pin} n={i + 1} />
            </div>
            {editable && (
              <div className="flex shrink-0 flex-col items-center">
                <button
                  type="button"
                  aria-label={`付箋${i + 1}をはがす`}
                  disabled={busy}
                  onClick={() => remove.mutate(pin.id)}
                  className="flex h-11 w-9 items-center justify-center rounded hover:bg-note-light disabled:opacity-50"
                >
                  <Icon name="close" />
                </button>
                {i > 0 && (
                  // ドラッグできない、スマートフォンとキーボードのため
                  <button
                    type="button"
                    aria-label={`付箋${i + 1}を1つ上へ`}
                    disabled={busy}
                    onClick={() => moveTo(i, i - 1)}
                    className="sr-only rotate-180 focus:not-sr-only focus:flex focus:h-9 focus:w-9 focus:items-center focus:justify-center [@media(pointer:coarse)]:not-sr-only [@media(pointer:coarse)]:flex [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-9 [@media(pointer:coarse)]:items-center [@media(pointer:coarse)]:justify-center"
                  >
                    <Icon name="chevronDown" />
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <FormAlert message={formMessage(remove.error) ?? formMessage(reorder.error)} />
    </section>
  );
}
