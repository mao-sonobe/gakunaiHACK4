import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { MyReview } from "../../api/types";
import { Icon } from "../../components/Icon";
import { PlaceMark } from "../../components/StickyPaper";
import { frameUrl } from "../../features/overlay/frame";
import type { ShotLimits } from "../../features/overlay/shotFile";
import { useOverlayPins } from "../../features/overlay/useOverlayPins";
import { useTabShot } from "../../features/overlay/useTabShot";
import { pinRatio } from "../../features/reviews/PinPlace";
import { StickyComposer } from "../../features/reviews/StickyComposer";
import { formMessage } from "../../lib/errors";
import { BottomSheet } from "./BottomSheet";
import { flyNote, NoteDeck, NotePile, NoteSlot } from "./NoteDeck";
import type { Spot } from "./PinForm";
import { ShotBoard } from "./ShotBoard";

/**
 * スマートフォンの枠の形（docs/05_screens.md の S-19「スマートフォンの枠の形」）。
 * 作品を下の帯の上いっぱいに出し、下の帯に付箋の束と貼った付箋の山を置く（パソコンの小窓と同じ動き）。
 * 束を押すか、束から作品へドラッグすると付箋モードになり、点線の型で書く。
 * 付箋モードに入るとき、抜けるときも枠（iframe）は作り直さない。作品の操作の続きを残すため、
 * 枠はいつも同じ場所に置き、上に層を重ねるだけにする
 */

/** 付箋の層や印が写真に入らないよう、消してから画面に反映されるまで待つ時間 */
const HIDE_MS = 250;
/** 下の帯の高さ（端末の下の余白は別に足す） */
const DOCK = 92;
const dockHeight = `calc(${DOCK}px + env(safe-area-inset-bottom))`;

/** 画面に描き終わるまで待つ。描いた型の場所を測るため */
const nextFrame = () =>
  new Promise<void>((r) =>
    typeof window.requestAnimationFrame === "function"
      ? window.requestAnimationFrame(() => r())
      : window.setTimeout(r, 16),
  );

/** 書いている付箋。spot が null なら作品全体への付箋。ready は、束から型まで飛び終えたか */
interface Draft {
  spot: Spot | null;
  ready: boolean;
}

interface Props {
  review: MyReview;
  frameable: boolean;
  stream: MediaStream | null;
  shareError: string | null;
  limits: ShotLimits;
}

export function MobileOverlay({ review, frameable, stream, shareError, limits }: Props) {
  const pins = review.pins ?? [];
  const p = review.project;
  const url = frameUrl(p?.deploy_url ?? "");
  const src = frameable ? url : null;
  const { add } = useOverlayPins(review.id);
  const shot = useTabShot(stream, shareError);
  const navigate = useNavigate();
  const area = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLButtonElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const pile = useRef<HTMLButtonElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  // 付箋モード：作品の上に層を重ね、型の欄を出す
  const [mode, setMode] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [shooting, setShooting] = useState(false);
  const [menu, setMenu] = useState(false);
  const [missed, setMissed] = useState(false);
  // 束からつまんだ白紙の場所
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const [overSlot, setOverSlot] = useState(false);
  // 束をつかんでいるあいだ。指やマウスの動きが作品の枠（iframe）に吸われないよう、画面全体に透明な覆いを重ねる
  const [holding, setHolding] = useState(false);
  // 束を引いて離したあとに来るクリックを、束を押したことにしない
  const dragged = useRef(false);

  const n = pins.length + 1;
  const spot = draft?.spot ?? null;

  const rectOf = (el: Element | null) => el?.getBoundingClientRect() ?? null;
  const fly = async (from: DOMRect | null, to: DOMRect | null) => {
    if (from && to) await flyNote(document, from, to);
  };
  const inside = (box: DOMRect | null, x: number, y: number) =>
    !!box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

  const save = async (comment: string, at: Spot | null) => {
    await add.mutateAsync({
      comment,
      page_xy: at ? [at.x, at.y] : [0, 0],
      viewport: at ? at.viewport : [0, 0],
      shot: at?.shot ?? null,
    });
  };

  /** 付箋モードをやめて、作品をふつうに使える状態に戻す */
  const closeMode = () => {
    setMode(false);
    setDraft(null);
  };

  /** 作品全体への付箋。束（またはつまんだ場所）から型へ1枚飛ばしてから書く */
  const pickWhole = async (from: DOMRect | null = rectOf(deck.current)) => {
    if (draft) return;
    setMode(true);
    setDraft({ spot: null, ready: false });
    await nextFrame();
    await fly(from, rectOf(slot.current));
    setDraft((d) => d && { ...d, ready: true });
  };

  /** 作品の x, y（画面の左上からのpx）に刺す。写真を撮り、印を落とし、束から型へ1枚飛ばしてから書く */
  const placeAt = async (x: number, y: number, from: DOMRect | null = rectOf(deck.current)) => {
    const box = rectOf(area.current);
    if (!box || box.width === 0 || shooting || draft) return;
    const lx = x - box.left;
    const ly = y - box.top;
    if (lx < 0 || ly < 0 || lx > box.width || ly > box.height) return;
    let image: Blob | null = null;
    if (shot.on) {
      setShooting(true);
      await new Promise((r) => setTimeout(r, HIDE_MS));
      image = await shot.take(box);
      setShooting(false);
      setMissed(image === null);
    }
    setMode(true);
    setDraft({
      spot: {
        x: Math.round(lx),
        y: Math.round(ly),
        viewport: [Math.round(box.width), Math.round(box.height)],
        shot: image,
      },
      ready: false,
    });
    await nextFrame();
    await fly(from, rectOf(slot.current));
    setDraft((d) => d && { ...d, ready: true });
  };

  /** 束をつまんだ。作品の上で離すとそこに刺し、型の上で離すと作品全体への付箋にする */
  const deckDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (draft || shooting || e.button !== 0) return;
    // 指が作品の枠（iframe）の上に行っても、動きを受け取り続ける
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setHolding(true);
    const start = { x: e.clientX, y: e.clientY, moved: false };
    const move = (ev: PointerEvent) => {
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return;
      start.moved = true;
      setDrag({ x: ev.clientX, y: ev.clientY });
      setOverSlot(inside(rectOf(slot.current), ev.clientX, ev.clientY));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      setHolding(false);
      setDrag(null);
      setOverSlot(false);
      if (!start.moved || ev.type !== "pointerup") return;
      dragged.current = true;
      window.setTimeout(() => (dragged.current = false), 0);
      const from = new DOMRect(ev.clientX - 30, ev.clientY - 22, 60, 44);
      if (inside(rectOf(slot.current), ev.clientX, ev.clientY)) {
        void pickWhole(from);
      } else if (inside(rectOf(area.current), ev.clientX, ev.clientY)) {
        // 枠に出せない作品は、場所を決められないので作品全体への付箋にする
        void (src ? placeAt(ev.clientX, ev.clientY, from) : pickWhole(from));
      } else {
        // どこにも貼らなければ、束に戻す
        void fly(from, rectOf(deck.current));
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  /** 束を押した。枠に出せる作品は付箋モードにして場所を選んでもらい、出せない作品はすぐ作品全体への付箋にする */
  const deckPress = () => {
    if (dragged.current || draft || shooting) return;
    if (!src || mode) void pickWhole();
    else setMode(true);
  };

  // まだ1枚も貼っていないあいだは、束から作品へ付箋が飛んでいく見本を繰り返し見せる
  const guide = !!src && !mode && !drag && !menu && pins.length === 0;
  useEffect(() => {
    const g = ghost.current;
    const from = rectOf(deck.current);
    const to = rectOf(area.current);
    if (!guide || !g || !from || !to || to.width === 0 || typeof g.animate !== "function") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const sx = from.left + from.width / 2 - 28;
    const sy = from.top + from.height / 2 - 21;
    const ex = to.left + to.width / 2 - 28;
    const ey = to.top + to.height / 2 - 21;
    const at = (x: number, y: number, r: number) => `translate(${x}px, ${y}px) rotate(${r}deg)`;
    const anim = g.animate(
      [
        { opacity: 0, transform: at(sx, sy, -2) },
        { opacity: 1, transform: at(sx + 4, sy - 12, -8), offset: 0.15 },
        { opacity: 1, transform: at(ex, ey, 3), offset: 0.62 },
        { opacity: 1, transform: `${at(ex, ey, 0)} scale(0.92)`, offset: 0.72 },
        { opacity: 0, transform: `${at(ex, ey, 0)} scale(0.92)` },
      ],
      { duration: 2600, delay: 400, iterations: Infinity, easing: "ease-in-out" },
    );
    return () => anim.cancel();
  }, [guide]);

  const status =
    add.data === false
      ? "付箋は貼れましたが、写真は送れませんでした"
      : missed
        ? "画面の写真を撮れませんでした。付箋はそのまま貼れます"
        : shot.error;

  const openWork = p && (
    <a href={p.deploy_url} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
      作品を新しいタブで開く
      <Icon name="external" size={14} />
    </a>
  );

  return (
    <main className="fixed inset-0 h-dvh overflow-hidden bg-white font-sans leading-body text-ink">
      {/* 作品。下の帯の上にいつも同じ場所で置き、作り直さない */}
      <div ref={area} className="absolute inset-x-0 top-0" style={{ bottom: dockHeight }}>
        {src ? (
          // sandbox：作品が、この画面ごと別のページへ移ることだけを止める
          <iframe
            src={src}
            title={`${p?.title ?? "作品"}の画面`}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
            className="h-full w-full border-0"
          />
        ) : (
          <ShotBoard
            sheet
            limits={limits}
            n={n}
            busy={add.isPending}
            error={formMessage(add.error)}
            onFree={() => void pickWhole()}
            onSave={(comment, at) => save(comment, at)}
            extra={openWork}
          />
        )}
        {src && (mode || drag) && (
          <div className={shooting ? "invisible" : ""}>
            {/* 書いているあいだは、作品を押しても何も起きないようにする */}
            {draft && <div aria-hidden="true" className="absolute inset-0" />}
            {!draft && (
              <button
                type="button"
                aria-label="付箋を貼る場所を選ぶ"
                onClick={(e) => {
                  const box = rectOf(area.current);
                  // キーボードで押したとき（detailが0）は、場所がないので真ん中にする
                  if (e.detail === 0 && box) {
                    void placeAt(box.left + box.width / 2, box.top + box.height / 2);
                  } else void placeAt(e.clientX, e.clientY);
                }}
                className={`absolute inset-0 cursor-crosshair bg-note/10 ring-4 ring-inset ${
                  drag ? "ring-ink" : "ring-note"
                }`}
              />
            )}
            {pins.map((pin, i) => {
              const at = pinRatio(pin);
              return (
                at && (
                  <span
                    key={pin.id}
                    aria-hidden="true"
                    className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
                    style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
                  >
                    <PlaceMark n={i + 1} size={34} />
                  </span>
                )
              );
            })}
            {spot && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
                style={{ left: spot.x, top: spot.y }}
              >
                {/* 刺した印が上から落ちてきて止まる */}
                <span className="pin-drop">
                  <PlaceMark n={n} />
                </span>
              </span>
            )}
          </div>
        )}
        {guide && (
          <p className="pointer-events-none absolute inset-x-3 top-3 rounded-full bg-ink/85 px-3 py-1.5 text-center text-hint text-white">
            下の束を押すか、作品へドラッグして付箋を貼ります
          </p>
        )}
        {src && drag && !overSlot && (
          <p className="pointer-events-none absolute inset-x-3 top-3 rounded-full bg-ink/85 px-3 py-1.5 text-center text-hint text-white">
            ここで離すと、その場所に貼れます
          </p>
        )}
      </div>

      {holding && (
        <div aria-hidden="true" className="fixed inset-0 z-40" style={{ touchAction: "none" }} />
      )}
      {drag && (
        // 束からはがした白紙。作品に落とすとそこに刺さる
        <span
          aria-hidden="true"
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2"
          style={{ left: drag.x, top: drag.y }}
        >
          <span className="paper block h-11 w-[60px] -rotate-6">
            <span className="paper-sheet block h-full w-full" />
          </span>
        </span>
      )}
      {/* 見本の付箋。束から作品へ飛んでいく */}
      <div
        ref={ghost}
        aria-hidden="true"
        className="paper pointer-events-none fixed left-0 top-0 z-40 h-[42px] w-14"
        style={{ opacity: 0, display: guide ? undefined : "none" }}
      >
        <div className="paper-sheet h-full w-full" />
      </div>

      {/* 付箋モードの欄。作品の下のほうに重ね、点線の型で書く。写真を撮るあいだは消す */}
      {mode && (
        <section
          aria-label="付箋を書く"
          className={`fixed inset-x-0 z-20 flex flex-col gap-2 rounded-t-2xl border-t border-gray-200 bg-white/95 px-3 pb-3 pt-2 shadow-[0_-8px_24px_rgba(0,0,0,0.12)] ${
            shooting ? "invisible" : ""
          }`}
          style={{ bottom: dockHeight }}
        >
          <div className="flex items-center gap-2">
            <p role="status" className="min-w-0 flex-1 text-sm font-bold">
              {draft
                ? spot
                  ? "押した場所への付箋を書きます"
                  : "作品全体への付箋を書きます"
                : src
                  ? "気になる場所を押すと、その場所に貼れます"
                  : "作品全体について書けます"}
            </p>
            <button
              type="button"
              aria-label="付箋モードをやめる"
              onClick={closeMode}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-gray-100"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
          <NoteSlot
            ref={slot}
            live={!!src}
            over={overSlot}
            hint={
              src
                ? "場所を決めるときは、上の作品を押すか、下の束からドラッグします"
                : "写真の上に貼るときは、上の写真を押します"
            }
            onPick={() => void pickWhole()}
          >
            {draft &&
              (draft.ready ? (
                <StickyComposer
                  key={pins.length}
                  className="w-full"
                  n={n}
                  label={spot ? "押した場所への付箋" : "作品全体への付箋"}
                  busy={add.isPending}
                  error={formMessage(add.error)}
                  onCancel={() => {
                    const from = rectOf(slot.current);
                    setDraft(null);
                    // 書くのをやめたら束に戻す。付箋モードのまま、場所を選び直せる
                    void fly(from, rectOf(deck.current));
                  }}
                  onSave={async (comment) => {
                    await save(comment, spot);
                    const from = rectOf(slot.current);
                    // 貼ったら、作品をふつうに使える状態に戻し、付箋を山へ飛ばす
                    closeMode();
                    void fly(from, rectOf(pile.current));
                  }}
                />
              ) : (
                // 飛んでくるあいだは、点線の型だけを見せる
                <div className="w-full rounded-md border-2 border-dashed border-ink bg-note-light" />
              ))}
          </NoteSlot>
        </section>
      )}

      {/* 下の帯：左に付箋の束、右に貼った付箋の山（押すと見直して送る） */}
      <div
        className={`fixed inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2 border-t border-gray-200 bg-white px-5 pt-3 ${
          shooting ? "invisible" : ""
        }`}
        style={{ height: dockHeight, paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
      >
        <NoteDeck
          ref={deck}
          hint={!!src && !mode && pins.length === 0}
          onPointerDown={deckDown}
          onPick={deckPress}
        />
        <button
          type="button"
          aria-label="メニュー"
          onClick={() => setMenu(true)}
          className="mb-5 flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold text-gray-600 hover:bg-gray-100"
        >
          …
        </button>
        <NotePile ref={pile} pins={pins} onClick={() => navigate(`/reviews/${review.id}/edit`)} />
      </div>

      {menu && (
        <BottomSheet label="付箋のメニュー" backdrop onClose={() => setMenu(false)}>
          <nav aria-label="付箋のメニュー" className="flex flex-col">
            <Link
              to={`/reviews/${review.id}/edit`}
              className="flex min-h-12 items-center gap-3 rounded px-2 font-bold hover:bg-gray-100"
            >
              <Icon name="send" size={18} />
              見直して送る（付箋{pins.length}枚）
            </Link>
            {src && shot.supported && !shot.on && (
              <button
                type="button"
                onClick={() => {
                  setMenu(false);
                  void shot.start();
                }}
                className="flex min-h-12 items-center gap-3 rounded px-2 text-left hover:bg-gray-100"
              >
                <Icon name="camera" size={18} />
                画面の写真も付ける
              </button>
            )}
            <Link
              to={p ? `/projects/${p.slug}` : "/"}
              className="flex min-h-12 items-center gap-3 rounded px-2 hover:bg-gray-100"
            >
              <Icon name="chevronLeft" size={18} />
              作品のページに戻る
            </Link>
            {p && (
              <a
                href={p.deploy_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-12 items-center gap-3 rounded px-2 hover:bg-gray-100"
              >
                <Icon name="external" size={18} />
                作品を新しいタブで開く
              </a>
            )}
          </nav>
        </BottomSheet>
      )}

      {status && !mode && !menu && !guide && (
        <p
          role="status"
          className="fixed inset-x-3 top-3 z-20 rounded-lg bg-ink/90 px-3 py-2 text-center text-hint text-white"
        >
          {status}
        </p>
      )}
    </main>
  );
}
