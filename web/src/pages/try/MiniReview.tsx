import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import type { MyReview } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { PlaceMark, StickyPaper } from "../../components/StickyPaper";
import { CommunityReviews } from "../../features/reviews/CommunityReviews";
import { useCommunityReviews } from "../../features/reviews/useReviews";
import { ServiceName, Wordmark } from "../../app/Header";
import { openMiniWindow } from "../../features/overlay/miniWindow";
import { useOverlayPins } from "../../features/overlay/useOverlayPins";
import { useWorkTab, type Frame } from "../../features/overlay/useWorkTab";
import { PinList } from "../../features/reviews/PinList";
import { pinRatio } from "../../features/reviews/PinPlace";
import { StickyComposer } from "../../features/reviews/StickyComposer";
import { formMessage } from "../../lib/errors";
import { flyNote, NoteDeck, NotePile, NoteSlot } from "./NoteDeck";

interface Props {
  review: MyReview;
  slug: string;
  /** 「レビューする」を押した画面で開いておいた小窓 */
  pip: Window | null;
  /** 「レビューする」を押したときに開けた作品のタブ */
  work: Window | null;
}

/**
 * S-19 小窓の形（枠に出せない作品。Document Picture-in-Pictureが使えるパソコンのブラウザ）。
 * 作品はふつうのタブで開き、レビューの小窓を上に浮かべて付箋を書く（docs/06_widget.md の1.1）
 */
export function MiniReview({ review, slug, pip: opened, work }: Props) {
  const [pip, setPip] = useState<Window | null>(opened);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const title = review.project?.title ?? "作品";

  useEffect(() => {
    if (!pip) return;
    const closed = () => setPip(null);
    pip.addEventListener("pagehide", closed);
    return () => pip.removeEventListener("pagehide", closed);
  }, [pip]);
  // この画面から離れたら、小窓も閉じる
  useEffect(() => () => pip?.close(), [pip]);

  const open = async () => {
    setError(null);
    try {
      setPip(await openMiniWindow());
    } catch {
      setError("小窓を開けませんでした。もう一度押してください");
    }
  };

  const pins = review.pins ?? [];
  // この作品に、前に送ったレビュー。みんなのレビューのうち、自分のもの
  const community = useCommunityReviews(slug, true);
  const sent = (community.data?.reviews ?? []).filter((r) => r.mine && r.id !== review.id);
  // 小窓の後ろのタブも、S-09と同じ見た目（上に「patch note｜作品名」、薄い灰色の地）にそろえる。作品名はリンクにしない
  return (
    <div className="min-h-screen bg-gray-50 font-sans leading-body text-gray-900">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex h-[67px] max-w-page items-center gap-3 px-4">
          <ServiceName />
          <span aria-hidden="true" className="text-gray-300">
            ｜
          </span>
          {/* 作品を開くのは小窓の「作品を開く」だけにする */}
          <span className="truncate font-bold">{title}</span>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-4 pb-24 pt-[33px]"
      >
        <div className="flex items-baseline gap-3">
          <h1 className="text-2xl font-black">{title}</h1>
          <span className="text-sm text-gray-600">付箋{pins.length}枚</span>
        </div>
        <h2 className="-mb-2 font-bold">いま書いているレビュー</h2>
        {!pip && (
          <button type="button" onClick={() => void open()} className="btn btn-brand self-start">
            <Icon name="pin" />
            小窓を開く
          </button>
        )}
        {pins.length > 0 ? (
          <PinList reviewId={review.id} pins={pins} editable />
        ) : (
          <StickyPaper className="max-w-sm" sheetClassName="p-5">
            <p className="font-bold">まだ付箋がありません</p>
            <p className="paper-sub mt-1 text-sm">小窓で書いた付箋が、ここに並びます</p>
          </StickyPaper>
        )}
        {sent.length > 0 && (
          <section aria-labelledby="sent-reviews" className="flex flex-col gap-4">
            <h2 id="sent-reviews" className="text-xl font-black">
              これまでに送ったレビュー
              <span className="ml-2 text-sm font-normal text-gray-600">{sent.length}件</span>
            </h2>
            {/* 見た目は、作品のページの「みんなのレビュー」（コメント欄）にそろえる */}
            <CommunityReviews reviews={sent} label="これまでに送ったレビュー" />
          </section>
        )}
        <Link to={`/projects/${slug}`} className="link flex items-center gap-1 self-start text-sm">
          <Icon name="chevronLeft" size={16} />
          作品のページに戻る
        </Link>
        <FormAlert message={error} />
        {pip &&
          createPortal(
            <MiniWindow
              win={pip}
              review={review}
              work={work}
              // 「レビューする」から来て、作品のタブを開けなかったとき
              blocked={opened !== null && work === null}
              onFinish={() => {
                navigate(`/reviews/${review.id}/edit`);
                pip.close();
                window.focus();
              }}
            />,
            pip.document.body,
          )}
      </main>
    </div>
  );
}

interface Spot {
  x: number;
  y: number;
  frame: Frame;
}

/** 書いている付箋。spot が null なら作品全体への付箋。ready は、束から型まで飛び終えたか */
interface Draft {
  spot: Spot | null;
  ready: boolean;
}

interface MiniWindowProps {
  /** 小窓。作品を開くのも共有を聞くのも、押された小窓から行う */
  win: Window;
  review: MyReview;
  /** もう開いている作品のタブ。あれば、共有を選ぶ画面をすぐ出す */
  work: Window | null;
  /** ポップアップが止められて、作品のタブを開けなかった */
  blocked: boolean;
  onFinish: () => void;
}

/** 小窓の中身 */
function MiniWindow({ win, review, work, blocked, onFinish }: MiniWindowProps) {
  const pins = review.pins ?? [];
  const p = review.project;
  const tab = useWorkTab();
  const { add } = useOverlayPins(review.id);
  const video = useRef<HTMLVideoElement>(null);
  // 開いた作品のタブ。こちらのプログラムで開いたタブなので、戻るときに閉じられる
  const workTab = useRef<Window | null>(work);
  const autoOpened = work !== null;
  const [opened, setOpened] = useState(autoOpened);
  // 作品のタブが開いたら、続けて共有を選ぶ画面を出す（1回だけ）
  const asked = useRef(false);
  useEffect(() => {
    if (!autoOpened || asked.current) return;
    asked.current = true;
    void tab.start(win);
  }, [autoOpened, tab, win]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const spot = draft?.spot ?? null;

  useEffect(() => {
    if (video.current) video.current.srcObject = tab.stream;
  }, [tab.stream, draft]);
  useEffect(() => {
    const url = spot?.frame.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [spot]);

  // 1回押すだけで、作品を開いて共有を選ぶ画面まで出す。先に作品のタブを開くので、選ぶ一覧に作品が出る。
  // 選ぶ画面は小窓から出す（プラットフォームのタブから出すと、作品のタブの裏に隠れる）。
  // どのタブを共有するかはブラウザが決めているので、レビュアーに選んでもらう（ページからは選べない）
  const begin = () => {
    // opener は切らない。切ると、ほかのサイトのタブをこちらから閉じられなくなる
    const w = p ? win.open(p.deploy_url, "_blank") : null;
    if (w) workTab.current = w;
    setOpened(true);
    void tab.start(win);
  };

  // patch noteに戻る。開いた作品のタブを閉じ、共有も止める。小窓はそのまま残し、また作品を開ける
  const back = () => {
    workTab.current?.close();
    workTab.current = null;
    tab.stop();
    setOpened(false);
    window.focus();
  };

  // 見直して送る画面へ。作品のタブは閉じ、共有も止める
  const finish = () => {
    workTab.current?.close();
    workTab.current = null;
    tab.stop();
    onFinish();
  };

  // 付箋をつまんで引っぱっているあいだの場所。pin は書いた付箋（番号つきの印になる）、deck は束からはがした白紙
  const [drag, setDrag] = useState<{ x: number; y: number; kind: "pin" | "deck" } | null>(null);
  const [overSlot, setOverSlot] = useState(false);
  const [reset, setReset] = useState(0);
  const drop = useRef<HTMLDivElement>(null);
  const deck = useRef<HTMLButtonElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const pile = useRef<HTMLButtonElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  // 束をドラッグして離したあとに来るクリックを、束を押したことにしない
  const dragged = useRef(false);

  const rectOf = (el: Element | null) => el?.getBoundingClientRect() ?? null;
  /** 付箋を1枚、from から to へ飛ばす。どちらかがなければ飛ばさない */
  const fly = async (from: DOMRect | null, to: DOMRect | null) => {
    if (from && to) await flyNote(win.document, from, to);
  };
  const inside = (box: DOMRect | null, x: number, y: number) =>
    !!box && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

  /** 作品全体への付箋。束（またはつまんだ場所）から型へ1枚飛ばしてから書く */
  const pickWhole = async (from: DOMRect | null = rectOf(deck.current)) => {
    if (draft) return;
    setDraft({ spot: null, ready: false });
    await fly(from, rectOf(slot.current));
    setDraft((d) => d && { ...d, ready: true });
  };

  /** 作品の画面の x, y に刺す。画面を止めて印を落とし、束から型へ1枚飛ばしてから書く */
  const placeAt = async (x: number, y: number, from: DOMRect | null = rectOf(deck.current)) => {
    const el = video.current;
    const box = rectOf(drop.current);
    if (draft || !el || !box || box.width === 0) return;
    const rx = (x - box.left) / box.width;
    const ry = (y - box.top) / box.height;
    if (rx < 0 || rx > 1 || ry < 0 || ry > 1) return;
    const frame = await tab.freeze(el);
    setDraft({
      spot: { x: Math.round(rx * frame.width), y: Math.round(ry * frame.height), frame },
      ready: false,
    });
    await fly(from, rectOf(slot.current));
    setDraft((d) => d && { ...d, ready: true });
  };

  /** 貼り終えた付箋を、型から右下の山へ飛ばす */
  const toPile = (from: DOMRect | null) => void fly(from, rectOf(pile.current));

  /** 束をつまんだ。作品の画面で離すとそこに刺し、型で離すと作品全体への付箋にする */
  const deckDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (draft || e.button !== 0) return;
    const w = e.currentTarget.ownerDocument.defaultView ?? window;
    const start = { x: e.clientX, y: e.clientY, moved: false };
    const move = (ev: PointerEvent) => {
      if (!start.moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 8) return;
      start.moved = true;
      setDrag({ x: ev.clientX, y: ev.clientY, kind: "deck" });
      setOverSlot(inside(rectOf(slot.current), ev.clientX, ev.clientY));
    };
    const up = (ev: PointerEvent) => {
      w.removeEventListener("pointermove", move);
      w.removeEventListener("pointerup", up);
      w.removeEventListener("pointercancel", up);
      setDrag(null);
      setOverSlot(false);
      if (!start.moved || ev.type !== "pointerup") return;
      dragged.current = true;
      w.setTimeout(() => (dragged.current = false), 0);
      const from = new DOMRect(ev.clientX - 30, ev.clientY - 22, 60, 44);
      if (inside(rectOf(drop.current), ev.clientX, ev.clientY)) {
        void placeAt(ev.clientX, ev.clientY, from);
      } else if (inside(rectOf(slot.current), ev.clientX, ev.clientY)) {
        void pickWhole(from);
      } else {
        // どこにも貼らなければ、束に戻す
        void fly(from, rectOf(deck.current));
      }
    };
    w.addEventListener("pointermove", move);
    w.addEventListener("pointerup", up);
    w.addEventListener("pointercancel", up);
  };

  /** 書いた付箋をつまんだ。引っぱると点に縮み、作品の画面の上で離すとそこに貼る */
  const startDrag = (
    comment: string,
    e: { clientX: number; clientY: number; view: Window | null },
  ) => {
    // 小窓は別の窓なので、その窓で動きを追う
    const w = e.view ?? window;
    const start = { x: e.clientX, y: e.clientY, moved: false };
    const move = (ev: PointerEvent) => {
      const far = Math.hypot(ev.clientX - start.x, ev.clientY - start.y);
      if (!start.moved && far < 8) return;
      if (!start.moved) {
        // 文字を選んでいる扱いにしない
        w.getSelection()?.removeAllRanges();
        (w.document.activeElement as HTMLElement | null)?.blur();
      }
      start.moved = true;
      setDrag({ x: ev.clientX, y: ev.clientY, kind: "pin" });
    };
    const up = async (ev: PointerEvent) => {
      w.removeEventListener("pointermove", move);
      w.removeEventListener("pointerup", up);
      w.removeEventListener("pointercancel", up);
      setDrag(null);
      const el = video.current;
      const box = drop.current?.getBoundingClientRect();
      if (!start.moved || ev.type !== "pointerup" || !el || !box) return;
      const rx = (ev.clientX - box.left) / box.width;
      const ry = (ev.clientY - box.top) / box.height;
      if (rx < 0 || rx > 1 || ry < 0 || ry > 1) return;
      const frame = await tab.freeze(el);
      try {
        await add.mutateAsync({
          comment,
          page_xy: [Math.round(rx * frame.width), Math.round(ry * frame.height)],
          viewport: [frame.width, frame.height],
          shot: frame.shot ?? null,
        });
        setReset((r) => r + 1);
        setDraft(null);
        toPile(new DOMRect(ev.clientX - 30, ev.clientY - 22, 60, 44));
      } catch {
        // エラーは付箋の下に出す
      } finally {
        if (frame.url) URL.revokeObjectURL(frame.url);
      }
    };
    w.addEventListener("pointermove", move);
    w.addEventListener("pointerup", up);
    w.addEventListener("pointercancel", up);
  };

  // まだ1枚も貼っていないあいだは、束から画面へ付箋が飛んでいく見本を繰り返し見せる
  const live = !!tab.stream;
  const guide = live && !draft && !drag && pins.length === 0;
  useEffect(() => {
    const g = ghost.current;
    const from = rectOf(deck.current);
    const to = rectOf(drop.current);
    if (!guide || !g || !from || !to || to.width === 0 || typeof g.animate !== "function") return;
    if (win.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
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
  }, [guide, win, opened]);

  const draftLabel = draft?.spot ? "押した場所への付箋" : "作品全体への付箋";

  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex items-center gap-1 border-b border-gray-200 bg-white px-1.5 py-1">
        <button
          type="button"
          onClick={back}
          aria-label="patch noteに戻る"
          title="作品のタブを閉じて、patch noteに戻ります"
          className="flex h-11 items-center gap-1 rounded px-2 text-sm font-bold hover:bg-gray-100"
        >
          <Icon name="chevronLeft" size={16} />
          <Wordmark />
        </button>
        <span aria-hidden="true" className="text-gray-300">
          ｜
        </span>
        {/* 作品を開くのは下の「作品を開く」だけにする */}
        {p && <span className="min-w-0 flex-1 truncate text-sm font-bold">{p.title}</span>}
      </div>

      {drag && (
        <span
          aria-hidden="true"
          className={`pointer-events-none fixed z-50 -translate-x-1/2 ${drag.kind === "pin" ? "-translate-y-full" : "-translate-y-1/2"}`}
          style={{ left: drag.x, top: drag.y }}
        >
          {drag.kind === "pin" ? (
            // つまんだら、付箋は作品の上に貼るときと同じ番号つきの印になる（カーソルくらいの大きさ）
            <PlaceMark n={pins.length + 1} size={26} />
          ) : (
            // 束からはがした白紙。画面に落とすとそこに刺さる
            <span className="paper block h-11 w-[60px] -rotate-6">
              <span className="paper-sheet block h-full w-full" />
            </span>
          )}
        </span>
      )}
      {/* 見本の付箋。束から画面へ飛んでいく */}
      <div
        ref={ghost}
        aria-hidden="true"
        className="paper pointer-events-none fixed left-0 top-0 z-40 h-[42px] w-14"
        style={{ opacity: 0, display: guide ? undefined : "none" }}
      >
        <div className="paper-sheet h-full w-full" />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-3">
        {spot ? (
          <div className="relative">
            {spot.frame.url ? (
              <img
                src={spot.frame.url}
                alt="付箋を貼るときに止めた画面"
                className="w-full rounded border border-gray-200"
              />
            ) : (
              <div className="aspect-video w-full rounded border border-gray-200 bg-gray-100" />
            )}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
              style={{
                left: `${(spot.x / Math.max(1, spot.frame.width)) * 100}%`,
                top: `${(spot.y / Math.max(1, spot.frame.height)) * 100}%`,
              }}
            >
              {/* 刺した印が上から落ちてきて止まる */}
              <span className="pin-drop">
                <PlaceMark n={pins.length + 1} size={34} />
              </span>
            </span>
          </div>
        ) : live ? (
          <div
            ref={drop}
            role="group"
            aria-label="作品の画面。押すか、付箋の束からドラッグすると、その場所に貼れます"
            onClick={(e) => void placeAt(e.clientX, e.clientY)}
            className={`relative cursor-crosshair overflow-hidden rounded border ${
              drag ? "border-ink ring-2 ring-note" : "border-gray-200"
            }`}
          >
            <video ref={video} autoPlay muted playsInline className="block w-full" />
            {/* 貼った付箋の印を、貼った場所に残す */}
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
                    <PlaceMark n={i + 1} size={30} />
                  </span>
                )
              );
            })}
            {!draft && (
              <p className="pointer-events-none absolute inset-x-2 bottom-2 rounded bg-ink/80 px-2 py-1 text-center text-[11px] text-white">
                {drag
                  ? "ここで離すと、その場所に貼れます"
                  : "気になる場所を押すか、下の束から付箋をドラッグします"}
              </p>
            )}
          </div>
        ) : (
          !draft &&
          (opened ? (
            <div className="flex flex-col gap-2">
              <p role="status" className="rounded-lg bg-gray-100 p-3 text-sm">
                開いた作品のタブを選んで、共有してください。共有すると、ここに作品の画面が映ります
              </p>
              {/* 取りやめたときも、すぐ下から選び直せるようにする */}
              <button
                type="button"
                onClick={() => void tab.start(win)}
                className="btn btn-brand min-h-[52px]"
              >
                <Icon name="camera" />
                作品のタブを共有する
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <button type="button" onClick={begin} className="btn btn-brand min-h-[52px]">
                <Icon name="external" />
                作品を開く
              </button>
              {blocked && (
                <p className="text-hint text-gray-600">
                  アドレスバーの右のアイコンから、このサイトのポップアップを常に許可すると、次からは作品が自動で開きます
                </p>
              )}
            </div>
          ))
        )}

        {(tab.error || add.data === false) && (
          <p role="status" className="text-hint text-gray-600">
            {add.data === false ? "付箋は貼れましたが、写真は送れませんでした" : tab.error}
          </p>
        )}

        {/* 束からはがした付箋が入る点線の型。ここで書いて、✓で右下の山へ積む */}
        <NoteSlot ref={slot} live={live} over={overSlot} onPick={() => void pickWhole()}>
          {draft &&
            (draft.ready ? (
              <StickyComposer
                key={`${pins.length}-${reset}`}
                className="w-full"
                n={pins.length + 1}
                label={draftLabel}
                busy={add.isPending}
                error={formMessage(add.error)}
                onCancel={() => {
                  const from = rectOf(slot.current);
                  setDraft(null);
                  setReset((r) => r + 1);
                  // 書くのをやめたら、束に戻す
                  void fly(from, rectOf(deck.current));
                }}
                onDragOut={live && !spot ? startDrag : undefined}
                onSave={async (comment) => {
                  await add.mutateAsync({
                    comment,
                    page_xy: spot ? [spot.x, spot.y] : [0, 0],
                    viewport: spot ? [spot.frame.width, spot.frame.height] : [0, 0],
                    shot: spot?.frame.shot ?? null,
                  });
                  const from = rectOf(slot.current);
                  setDraft(null);
                  toPile(from);
                }}
              />
            ) : (
              // 飛んでくるあいだは、点線の型だけを見せる
              <div className="w-full rounded-md border-2 border-dashed border-ink bg-note-light" />
            ))}
        </NoteSlot>

        <div className="sticky bottom-2 mt-auto flex items-end justify-between gap-3 rounded-2xl border border-gray-200 bg-white/95 px-5 pb-2 pt-4 shadow-lg">
          <NoteDeck
            ref={deck}
            hint={live && !draft && pins.length === 0}
            onPointerDown={deckDown}
            onPick={() => {
              if (!dragged.current) void pickWhole();
            }}
          />
          <NotePile ref={pile} pins={pins} onClick={finish} />
        </div>
      </div>
    </div>
  );
}
