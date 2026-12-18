import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";

/**
 * スマートフォンの枠の形で、作品の上に浮かべる丸いボタン（docs/05_screens.md の S-19「スマートフォンの枠の形」）。
 * 押すと付箋モード、長く押すとメニュー。指で引くと動かせ、離すと近い方の左右の端に寄る。
 * 置いた場所はこの端末に覚えておく
 */

const KEY = "fbp.try.note-button";
const SIZE = 56;
const MARGIN = 12;
/** これより動いたら、押したのではなく引いたとみなす */
const DRAG_PX = 8;
const LONG_PRESS_MS = 500;
/** 付箋モードのあいだ、ボタンの上（上の端に近いときは下）に出す送るボタンの大きさと間 */
const SEND_SIZE = 48;
const SEND_GAP = 12;

interface Place {
  side: "left" | "right";
  /** 上からの位置。動かせる高さに対する割合（0〜1） */
  y: number;
}

const DEFAULT_PLACE: Place = { side: "right", y: 0.85 };

export function loadPlace(): Place {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Place> | null;
    if (v && (v.side === "left" || v.side === "right") && typeof v.y === "number") {
      return { side: v.side, y: Math.min(1, Math.max(0, v.y)) };
    }
  } catch {
    // 壊れていたら初めの場所にする
  }
  return DEFAULT_PLACE;
}

function savePlace(p: Place) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // 覚えられなくても動かせる
  }
}

interface Props {
  /** 貼った付箋の枚数 */
  count: number;
  /** 付箋モードのあいだ */
  active: boolean;
  onPress: () => void;
  onLongPress: () => void;
  /** 付箋を見直して送る画面（S-09）。付箋モードのあいだ、ボタンの上に紙飛行機の丸を出す */
  sendTo: string;
}

export function FloatingNote({ count, active, onPress, onLongPress, sendTo }: Props) {
  const [place, setPlace] = useState<Place>(loadPlace);
  // 引いているあいだの位置（画面の左上からのpx）
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(
    null,
  );
  const timer = useRef<number | null>(null);
  const longPressed = useRef(false);
  // 離したあとに来るclickで、引いたことを見分ける
  const dragged = useRef(false);
  const dragAt = useRef<{ x: number; y: number } | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const clearTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    start.current = {
      x: e.clientX,
      y: e.clientY,
      dx: e.clientX - box.left,
      dy: e.clientY - box.top,
      moved: false,
    };
    longPressed.current = false;
    dragged.current = false;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    clearTimer();
    timer.current = window.setTimeout(() => {
      longPressed.current = true;
      onLongPress();
    }, LONG_PRESS_MS);
  };

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const s = start.current;
    if (!s) return;
    if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < DRAG_PX) return;
    s.moved = true;
    clearTimer();
    const maxX = window.innerWidth - SIZE;
    const maxY = window.innerHeight - SIZE;
    const at = {
      x: Math.min(maxX, Math.max(0, e.clientX - s.dx)),
      y: Math.min(maxY, Math.max(0, e.clientY - s.dy)),
    };
    dragAt.current = at;
    setDrag(at);
  };

  const onPointerUp = () => {
    const s = start.current;
    start.current = null;
    clearTimer();
    dragged.current = s?.moved ?? false;
    const drag = dragAt.current;
    dragAt.current = null;
    if (s?.moved && drag) {
      const range = Math.max(1, window.innerHeight - SIZE - MARGIN * 2);
      const next: Place = {
        side: drag.x + SIZE / 2 < window.innerWidth / 2 ? "left" : "right",
        y: Math.min(1, Math.max(0, (drag.y - MARGIN) / range)),
      };
      setPlace(next);
      savePlace(next);
    }
    setDrag(null);
  };

  const style = drag
    ? { left: drag.x, top: drag.y }
    : {
        [place.side]: MARGIN,
        top: `calc(${MARGIN}px + (100dvh - ${SIZE + MARGIN * 2}px) * ${place.y})`,
      };

  // 送るボタンは、付箋のボタンの上に出す。上の端に近いときは下に出す
  const sendBelow = place.y < 0.15;
  const sendOffset = sendBelow ? SIZE + SEND_GAP : -(SEND_SIZE + SEND_GAP);
  const sendStyle = {
    [place.side]: MARGIN + (SIZE - SEND_SIZE) / 2,
    top: `calc(${MARGIN}px + (100dvh - ${SIZE + MARGIN * 2}px) * ${place.y} + ${sendOffset}px)`,
    width: SEND_SIZE,
    height: SEND_SIZE,
  };

  return (
    <>
      {active && !drag && (
        <Link
          to={sendTo}
          aria-label={`付箋${count}枚を見直して送る`}
          title="見直して送る"
          style={sendStyle}
          className="fixed z-10 flex items-center justify-center rounded-full bg-brand text-white shadow-lg ring-1 ring-black/10 hover:bg-brand-dark"
        >
          <Icon name="send" size={20} />
          {count > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-note px-1 text-[11px] font-bold leading-none text-ink ring-2 ring-white">
              {count}
            </span>
          )}
        </Link>
      )}
      <button
        type="button"
        aria-label={active ? "付箋モードをやめる" : `付箋を貼る（いま${count}枚）`}
        aria-pressed={active}
        title="押すと付箋を貼れます。長く押すとメニュー。引くと動かせます"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={(e) => {
          // 長押しで出るブラウザのメニューを止め、こちらのメニューを出す
          e.preventDefault();
          if (!longPressed.current) {
            longPressed.current = true;
            onLongPress();
          }
        }}
        onClick={(e) => {
          // キーボードで押したとき（detailが0）は、そのまま押したことにする
          if (e.detail === 0) {
            onPress();
            return;
          }
          // 引いたあと、長く押したあとの離しは押したことにしない
          if (dragged.current || longPressed.current) return;
          onPress();
        }}
        style={{ ...style, width: SIZE, height: SIZE, touchAction: "none" }}
        className={`fixed z-10 flex select-none items-center justify-center rounded-full shadow-lg ring-1 ring-black/10 transition-colors ${
          active ? "bg-ink text-white" : "bg-note text-ink"
        } ${drag ? "" : "transition-[left,right,top]"}`}
      >
        <Icon name={active ? "close" : "note"} size={24} />
        {count > 0 && !active && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-ink px-1 text-[11px] font-bold leading-none text-white ring-2 ring-white">
            {count}
          </span>
        )}
      </button>
    </>
  );
}
