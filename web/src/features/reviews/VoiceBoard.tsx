import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LockedReview, ProjectReview, ReviewPin, UnlockedReview } from "../../api/types";
import mosaic from "../../assets/mosaic.svg";
import { Icon } from "../../components/Icon";
import { StickyPaper } from "../../components/StickyPaper";
import { NoteAiButton, NoteAiRecords } from "../improve/NoteAi";
import { usePickTo } from "../home/PickSheet";
import { relativeTime } from "../../lib/time";
import { PinShot, pinRatio, placeLabel } from "./PinPlace";
import { deviceLabels } from "./ReviewCard";

/** 届いた声1つ。付箋1枚か、付箋のない（前の書き方の）レビュー1件 */
export interface Voice {
  key: string;
  review: UnlockedReview;
  /** 付箋のないレビューはnull。「直した」はレビューの対応状況で持つ */
  pin: ReviewPin | null;
  /** 付箋を貼った画面のパス。付箋のないレビューは空 */
  path: string;
  comment: string;
  fixed: boolean;
  /** レビューの中での付箋の番号 */
  n: number;
}

/** 読めるレビューを、声の一覧にする（新しいレビューが先） */
export function toVoices(reviews: ProjectReview[]): Voice[] {
  const out: Voice[] = [];
  for (const r of reviews) {
    if (r.locked) continue;
    if (r.pins.length === 0) {
      out.push({
        key: `review-${r.id}`,
        review: r,
        pin: null,
        path: "",
        comment: r.one_fix || r.stuck_point || r.free_text || "",
        fixed: r.author_status === "done",
        n: 1,
      });
      continue;
    }
    r.pins.forEach((pin, i) =>
      out.push({
        key: `pin-${pin.id}`,
        review: r,
        pin,
        path: pin.page_path,
        comment: pin.comment,
        fixed: pin.fixed === true,
        n: i + 1,
      }),
    );
  }
  return out;
}

/** 付箋の上に出す画面の名前 */
export function screenName(path: string): string {
  if (path === "") return "画面を選ばずに書かれた声";
  if (path === "/") return "トップ";
  return path;
}

/**
 * 声を1枚ずつの付箋にする。並びは新しい声が先。
 * 前は同じ画面の声を束にしていたが、1ページの作品では全部が1つの束になってしまうので、まとめない
 */
function bundle(voices: Voice[]): { id: string; path: string; voices: Voice[] }[] {
  return voices.map((v) => ({ id: v.key, path: v.path, voices: [v] }));
}

/** 少しずつ違う向きに傾けて、貼った紙らしく見せる（Figmaの角度） */
const tilts = [-1.6, 1.2, -0.8, 1.8, 1.4, -1.2, 1.3, -1.5, 0.9];

function countText(voices: Voice[]): string {
  const fixed = voices.filter((v) => v.fixed).length;
  if (fixed === 0) return `${voices.length}枚`;
  if (fixed === voices.length) return `${voices.length}枚・全部直した`;
  return `${voices.length}枚・直した${fixed}枚`;
}

interface Props {
  /** 作品のslug。付箋からAIと直すときに使う */
  slug: string;
  reviews: ProjectReview[];
  /** 読めないレビューの次にすることの文言（サーバーが解放方式に合わせて返す） */
  nextAction: string | null;
  busy: boolean;
  /** 付箋の「直した」を付け外しする */
  onFixed: (pinIds: string[], on: boolean) => void;
  /** 付箋のないレビューは、対応状況で「直した」を表す */
  onReviewFixed: (reviewIds: string[], on: boolean) => void;
  /** 束に入っているレビューの全文を開く */
  onReadAll: (reviewIds: string[]) => void;
}

/**
 * S-08 レビュータブ：届いた声を、1枚ずつの付箋で見せる（Figma「B2 付箋で見る」76:1114）。
 * 黄はまだ直していない声、緑は直した声、モザイクはまだ読めない声
 */
export function VoiceBoard({
  slug,
  reviews,
  nextAction,
  busy,
  onFixed,
  onReviewFixed,
  onReadAll,
}: Props) {
  const pickTo = usePickTo();
  const voices = toVoices(reviews);
  const locked = reviews.filter((r): r is LockedReview => r.locked);
  // 開いた束。押した束の声だけを開く（同じ画面でも、黄色の束と緑の束は別々に開く）。
  // 開いている間に「直した」を付け外ししても、声は束から抜けない
  const [open, setOpen] = useState<{ id: string; path: string; keys: string[] } | null>(null);
  const openers = useRef(new Map<string, HTMLButtonElement>());

  const openVoices = open === null ? [] : voices.filter((v) => open.keys.includes(v.key));
  // 開いた束の声がなくなったら（ほかの人が消したなど）閉じる
  const shown = open !== null && openVoices.length > 0 ? open : null;
  const rest = shown === null ? voices : voices.filter((v) => !shown.keys.includes(v.key));
  const todo = bundle(rest.filter((v) => !v.fixed));
  const done = bundle(rest.filter((v) => v.fixed));
  const lockedCount = locked.reduce((n, r) => n + Math.max(1, r.pin_count), 0);
  const todoCount = voices.filter((v) => !v.fixed).length + lockedCount;
  const doneCount = voices.filter((v) => v.fixed).length;

  const close = () => {
    const at = shown;
    setOpen(null);
    if (at !== null) requestAnimationFrame(() => openers.current.get(at.id)?.focus());
  };

  const setFixed = (vs: Voice[], on: boolean) => {
    const pins = vs.flatMap((v) => (v.pin ? [v.pin.id] : []));
    const plain = vs.flatMap((v) => (v.pin ? [] : [v.review.id]));
    if (pins.length > 0) onFixed(pins, on);
    if (plain.length > 0) onReviewFixed(plain, on);
  };

  const note = (key: string, path: string, vs: Voice[], color: "yellow" | "green", i: number) => {
    const id = `${color}-${key}`;
    return (
      <li key={id}>
        <BundleNote
          voices={vs}
          path={path}
          color={color}
          tilt={tilts[i % tilts.length]}
          onOpen={() => setOpen({ id, path, keys: vs.map((v) => v.key) })}
          buttonRef={(el) => {
            if (el) openers.current.set(id, el);
          }}
        />
      </li>
    );
  };

  const board = (
    <div className="flex min-w-0 flex-col gap-12">
      <section aria-labelledby="todo-heading" className="flex flex-col gap-5">
        <h2 id="todo-heading" className="flex items-baseline gap-3">
          <span className="text-[22px] font-black">まだ直していない</span>
          <span className="text-[15px] font-medium text-gray-700">{todoCount}枚</span>
        </h2>
        {todo.length === 0 && locked.length === 0 ? (
          <p className="text-gray-700">まだ直していない声はありません。</p>
        ) : (
          <ul className={gridClass}>
            {todo.map((b, i) => note(b.id, b.path, b.voices, "yellow", i))}
            {locked.map((r, i) => (
              <li key={r.id}>
                <LockedNote review={r} tilt={tilts[(todo.length + i + 4) % tilts.length]} />
              </li>
            ))}
          </ul>
        )}
        {locked.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <p className="text-[15px] font-medium">
              {nextAction ?? "モザイクの付箋は、ほかの作品にレビューを1件書くと読めます。"}
            </p>
            <Link to={pickTo} className="btn btn-ink">
              レビューを書く
            </Link>
          </div>
        )}
      </section>

      <section aria-labelledby="done-heading" className="flex flex-col gap-5">
        <h2 id="done-heading" className="flex items-baseline gap-3">
          <span className="text-[22px] font-black">直した</span>
          <span className="text-[15px] font-medium text-gray-700">{doneCount}枚</span>
        </h2>
        {done.length === 0 ? (
          <p className="text-gray-700">
            {doneCount === 0
              ? "付箋を開いて「直した」の印を付けると、緑の付箋になってここに移ります。"
              : "開いている付箋のほかに、直した声はありません。"}
          </p>
        ) : (
          <ul className={gridClass}>
            {done.map((b, i) => note(b.id, b.path, b.voices, "green", i + 2))}
          </ul>
        )}
      </section>
    </div>
  );

  if (shown === null) return board;
  return (
    <div className="flex flex-col gap-12 lg:grid lg:grid-cols-[minmax(0,548px)_minmax(0,1fr)] lg:items-start">
      <OpenNote
        key={shown.id}
        slug={slug}
        path={shown.path}
        voices={openVoices}
        busy={busy}
        onClose={close}
        onFixed={setFixed}
        onReadAll={() => onReadAll([...new Set(openVoices.map((v) => v.review.id))])}
      />
      {board}
    </div>
  );
}

const gridClass =
  "grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-x-10 gap-y-10 sm:grid-cols-[repeat(auto-fill,minmax(210px,1fr))] lg:gap-x-[60px]";

/** 重なった紙。束の声が多いほど、後ろの紙が増える（2枚まで） */
function Stack({ color, layers }: { color: "yellow" | "green"; layers: number }) {
  return (
    <>
      {layers >= 2 && (
        <StickyPaper
          color={color}
          className="absolute inset-0 translate-x-[5px] translate-y-[6px] rotate-[2.2deg]"
          sheetClassName="h-full"
        >
          {null}
        </StickyPaper>
      )}
      {layers >= 1 && (
        <StickyPaper
          color={color}
          className="absolute inset-0 -translate-x-[3px] translate-y-[2px] -rotate-[1.6deg]"
          sheetClassName="h-full"
        >
          {null}
        </StickyPaper>
      )}
    </>
  );
}

function NoteFace({
  color,
  layers,
  children,
}: {
  color: "yellow" | "green";
  layers: number;
  children: ReactNode;
}) {
  return (
    <>
      <Stack color={color} layers={layers} />
      <StickyPaper
        color={color}
        className="absolute inset-0"
        sheetClassName="flex h-full flex-col p-6"
      >
        {children}
      </StickyPaper>
    </>
  );
}

/** 付箋1枚。押すと開く */
function BundleNote({
  voices,
  path,
  color,
  tilt,
  onOpen,
  buttonRef,
}: {
  voices: Voice[];
  path: string;
  color: "yellow" | "green";
  tilt: number;
  onOpen: () => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
}) {
  const name = screenName(path);
  const title = voices[0].comment;
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onOpen}
      aria-label={`${name}：${title}${voices.length > 1 ? `（${voices.length}枚）` : ""}を開く`}
      className="relative block aspect-square w-full max-w-[244px] cursor-pointer rounded-sm text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <NoteFace color={color} layers={Math.min(voices.length - 1, 2)}>
        <span className="paper-sub truncate text-sm font-medium">{name}</span>
        <span className="mt-2 line-clamp-4 text-xl font-bold leading-[1.55]">{title}</span>
        {voices.length > 1 && (
          <span className="mt-auto text-[15px] font-bold">{voices.length}枚</span>
        )}
      </NoteFace>
    </button>
  );
}

/** まだ読めない声。文の代わりにモザイクを出す（文そのものは受け取っていない） */
function LockedNote({ review, tilt }: { review: LockedReview; tilt: number }) {
  const pickTo = usePickTo();
  return (
    <div
      className="relative aspect-square w-full max-w-[244px]"
      style={{ transform: `rotate(${tilt}deg)` }}
    >
      <NoteFace color="yellow" layers={0}>
        <span className="paper-sub flex items-center gap-2 text-sm font-medium">
          <Icon name="lock" size={16} />
          <span>
            <span className="sr-only">まだ読めない声、</span>
            {relativeTime(review.submitted_at)}
          </span>
        </span>
        <img src={mosaic} alt="" className="mt-4 h-auto w-full max-w-[192px]" />
      </NoteFace>
      <Link
        to={pickTo}
        aria-label="ほかの作品にレビューを書いて読めるようにする"
        title="レビューを書く"
        className="absolute right-4 top-3.5 flex size-9 items-center justify-center rounded-full bg-white/55 text-ink hover:bg-white/80"
      >
        <Icon name="send" size={20} />
      </Link>
    </div>
  );
}

/** 開いた付箋：同じ画面の声を全部並べ、1つずつ「直した」の印を付ける（Figma 103:1463） */
function OpenNote({
  slug,
  path,
  voices,
  busy,
  onClose,
  onFixed,
  onReadAll,
}: {
  slug: string;
  path: string;
  voices: Voice[];
  busy: boolean;
  onClose: () => void;
  onFixed: (vs: Voice[], on: boolean) => void;
  onReadAll: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const todo = voices.filter((v) => !v.fixed);
  const title = (todo[0] ?? voices[0]).comment;
  const [aiMessage, setAiMessage] = useState("");

  useEffect(() => {
    heading.current?.focus();
  }, [path]);

  return (
    <section
      aria-labelledby="open-note-heading"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <StickyPaper
        color={todo.length > 0 ? "yellow" : "green"}
        sheetClassName="relative flex flex-col px-6 pb-8 pt-7 sm:px-9"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="付箋を閉じる"
          title="閉じる"
          className="absolute right-4 top-4 flex size-11 items-center justify-center rounded-full hover:bg-black/5"
        >
          <Icon name="close" size={22} />
        </button>
        <p className="paper-sub pr-12 text-sm font-medium">{screenName(path)}</p>
        <h3
          id="open-note-heading"
          ref={heading}
          tabIndex={-1}
          className="mt-1 pr-12 text-[25px] font-black leading-[1.5] outline-none"
        >
          {title}
        </h3>
        {voices.length > 1 && <p className="mt-1 text-sm font-bold">{countText(voices)}</p>}

        <ul className="mt-5 flex flex-col">
          {voices.map((v) => (
            <li key={v.key} className="flex flex-col gap-2.5 border-t border-ink/20 pb-5 pt-4">
              <label className="flex cursor-pointer items-start gap-3.5">
                <input
                  type="checkbox"
                  checked={v.fixed}
                  disabled={busy}
                  onChange={(e) => onFixed([v], e.target.checked)}
                  aria-label={`直した：${v.comment}`}
                  className="mt-0.5 size-6 shrink-0 cursor-pointer accent-ink"
                />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span
                    className={`whitespace-pre-wrap font-medium ${v.fixed ? "text-gray-700 line-through" : ""}`}
                  >
                    {v.comment}
                  </span>
                  <span className="paper-sub text-[13px]">
                    {v.review.reviewer.display_name}・{relativeTime(v.review.submitted_at)}・
                    {deviceLabels[v.review.device_type]}
                  </span>
                </span>
              </label>
              {v.pin && <VoicePlace pin={v.pin} n={v.n} />}
            </li>
          ))}
        </ul>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-ink/20 pt-5">
          {todo.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => onFixed(todo, true)}
              className="btn btn-ink"
            >
              {voices.length > 1 ? "全部直した" : "直した"}
            </button>
          )}
          {/* まだ直していない声は、つないだ自分のAIと直せる（docs/07_ai.mdの9.8） */}
          <NoteAiButton slug={slug} voice={todo[0] ?? null} onOpened={setAiMessage} />
          <button
            type="button"
            onClick={onReadAll}
            className="font-medium underline underline-offset-4"
          >
            レビューの全文を読む
          </button>
        </div>
        <p role="status" className="paper-sub mt-3 text-[13px] empty:hidden">
          {aiMessage}
        </p>
        <div className="mt-5">
          <NoteAiRecords slug={slug} voice={voices[0]} />
        </div>
      </StickyPaper>
    </section>
  );
}

/** 付箋の写真と、貼った場所の言葉 */
function VoicePlace({ pin, n }: { pin: ReviewPin; n: number }) {
  const at = pinRatio(pin);
  // 写真も場所も分からない付箋は、空の枠を出さない
  if (!pin.screenshot_url && !at && pin.page_path === "/") return null;
  return (
    <div className="flex flex-col gap-1.5 pl-[38px]">
      <PinShot pin={pin} n={n} className="w-full max-w-[428px]" />
      {pin.screenshot_url && at && (
        <p className="paper-sub text-[13px]">
          {pin.page_path !== "/" && `${pin.page_path}・`}
          {placeLabel(at)}
        </p>
      )}
    </div>
  );
}
