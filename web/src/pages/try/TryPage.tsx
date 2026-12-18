import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { MyReview } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { Icon, type IconName } from "../../components/Icon";
import { PlaceMark } from "../../components/StickyPaper";
import { frameUrl } from "../../features/overlay/frame";
import type { ShotLimits } from "../../features/overlay/shotFile";
import { clearLaunch, peekLaunch, useFrameCheck } from "../../features/overlay/launch";
import { canUseMiniWindow } from "../../features/overlay/miniWindow";
import { useOverlayPins } from "../../features/overlay/useOverlayPins";
import { useTabShot } from "../../features/overlay/useTabShot";
import { pinRatio } from "../../features/reviews/PinPlace";
import { StickyComposer } from "../../features/reviews/StickyComposer";
import { PinList } from "../../features/reviews/PinList";
import { useReview, useStartedReview } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";
import { MiniReview } from "./MiniReview";
import { MobileOverlay } from "./MobileOverlay";
import { PinForm, type Spot } from "./PinForm";
import { ShotBoard } from "./ShotBoard";

/**
 * スマートフォンの枠の形にするか（docs/05_screens.md の S-19）。開いたときに1回だけ決める。
 * 向きを変えるたびに形を変えると、枠（iframe）が作り直されて作品の続きが消えるため
 */
function isPhone(): boolean {
  if (typeof window.matchMedia !== "function") return false;
  if (window.matchMedia("(max-width: 767px)").matches) return true;
  // 横向きのスマートフォン：指で操作し、画面の短い辺が768px未満
  return (
    window.matchMedia("(pointer: coarse)").matches &&
    Math.min(window.screen.width, window.screen.height) < 768
  );
}

/** 選んだ写真を縮める上限。サーバーが rules で返す（docs/04_api.md の GET /reviews/{id}） */
function shotLimits(review: MyReview): ShotLimits {
  const rules = review.rules as { shot_max_width?: number; shot_max_bytes?: number } | undefined;
  return {
    maxWidth: rules?.shot_max_width ?? 1280,
    maxBytes: rules?.shot_max_bytes ?? 1024 * 1024,
  };
}

/**
 * S-19 作品の上から付箋を貼る（docs/05_screens.md、docs/06_widget.md の1.1）。
 * 枠に出せる作品は同じタブの枠で、出せない作品は小窓で。「レビューする」を押した画面で
 * 共有や小窓を用意してあれば（launch）、それを受け取ってすぐ書ける状態にする
 */
export function TryPage() {
  const { slug = "" } = useParams();
  const [launch] = useState(() => peekLaunch(slug));
  useEffect(() => () => clearLaunch(slug), [slug]);
  const { draft, error: startError } = useStartedReview(slug);
  const { data: review, error } = useReview(draft?.id);
  const [phone] = useState(isPhone);
  const frame = useFrameCheck(
    slug,
    review?.project?.deploy_url,
    review !== undefined && !launch && !canUseMiniWindow(),
  );

  if (review && (launch || canUseMiniWindow() || !frame.isPending)) {
    // 小窓が使えるパソコンは、作品のページ（ふつうのタブ）で使ってもらう
    const mini = launch ? launch.mode === "mini" : canUseMiniWindow();
    const frameable = launch ? true : frame.data !== false;
    if (mini) {
      return (
        <MiniReview
          review={review}
          slug={slug}
          pip={launch?.pip ?? null}
          work={launch?.work ?? null}
        />
      );
    }
    return phone ? (
      <MobileOverlay
        review={review}
        frameable={frameable}
        stream={launch?.stream ?? null}
        shareError={launch?.shareError ?? null}
        limits={shotLimits(review)}
      />
    ) : (
      <Overlay
        review={review}
        slug={slug}
        frameable={frameable}
        stream={launch?.stream ?? null}
        shareError={launch?.shareError ?? null}
      />
    );
  }
  const failure = startError ?? error;
  return (
    <main className="flex min-h-screen flex-col items-start gap-4 bg-gray-50 p-6 font-sans leading-body text-ink">
      {failure ? <FormAlert message={formMessage(failure)} /> : <p>作品を開いています</p>}
      <Link to={`/projects/${slug}`} className="link">
        作品のページに戻る
      </Link>
    </main>
  );
}

/** 送るボタンの見た目。紙飛行機と、右上に付箋の枚数 */
export function SendMark({ n }: { n: number }) {
  return (
    <>
      <Icon name="send" size={20} />
      {n > 0 && (
        <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-note px-1 text-[11px] font-bold leading-none text-ink ring-2 ring-white">
          {n}
        </span>
      )}
    </>
  );
}

export const sendClass =
  "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-dark";

/** 付箋を見直して送る画面（S-09）へのリンク。紙飛行機に付箋の枚数を添える */
export function ReviewLink({ review, onClick }: { review: MyReview; onClick?: () => void }) {
  const n = review.pins?.length ?? 0;
  return (
    <Link
      to={`/reviews/${review.id}/edit`}
      onClick={onClick}
      aria-label={`付箋${n}枚を見直して送る`}
      title="見直して送る"
      className={sendClass}
    >
      <SendMark n={n} />
    </Link>
  );
}

export function ToolButton({
  icon,
  label,
  pressed,
  onClick,
}: {
  icon: IconName;
  label: string;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
        pressed ? "bg-ink text-white" : "text-ink hover:bg-gray-100"
      }`}
    >
      <Icon name={icon} size={19} />
    </button>
  );
}

/** 付箋の層や印が写真に入らないよう、消してから画面に反映されるまで待つ時間 */
const HIDE_MS = 250;

/** スマホの大きさで見るときの枠（iPhoneのよくある大きさ） */
const MOBILE = { w: 390, h: 844 };

interface OverlayProps {
  review: MyReview;
  slug: string;
  frameable: boolean;
  stream: MediaStream | null;
  shareError: string | null;
}

/**
 * 枠の形（同じタブ）。作品をタブいっぱいに出し、右に小窓と同じ見た目のレビュー欄を浮かべる。
 * スマホ、共有できないパソコン、小窓が使えないブラウザもこの形
 */
function Overlay({ review, frameable, stream, shareError }: OverlayProps) {
  const pins = review.pins ?? [];
  const p = review.project;
  const url = frameUrl(p?.deploy_url ?? "");
  const src = frameable ? url : null;
  const { add } = useOverlayPins(review.id);
  const shot = useTabShot(stream, shareError);
  const area = useRef<HTMLDivElement>(null);
  const [placing, setPlacing] = useState(false);
  // ＋をつまんで引っぱっているあいだの、指やマウスの場所
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const grab = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  // 引っぱり終えた直後に来るclickを、押したことにしない
  const dropped = useRef(false);
  const [shooting, setShooting] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  // 場所を決めずに書いている付箋。枠に出せない作品は、はじめから出す
  const [free, setFree] = useState(!src);
  const [mobile, setMobile] = useState(false);
  // 共有しているのに、写真を撮れなかった
  const [missed, setMissed] = useState(false);

  const save = async (comment: string, at: Spot | null) => {
    await add.mutateAsync({
      comment,
      page_xy: at ? [at.x, at.y] : [0, 0],
      viewport: at ? at.viewport : [0, 0],
      shot: at?.shot ?? null,
    });
  };
  const composer = {
    n: pins.length + 1,
    busy: add.isPending,
    error: formMessage(add.error),
  };

  const onPlace = (e: MouseEvent) =>
    // キーボードで押したとき（detailが0）は、場所がないので中央にする
    placeAt(e.detail === 0 ? null : { x: e.clientX, y: e.clientY });

  /** 画面の座標（nullなら作品の真ん中）に付箋を置く */
  const placeAt = async (at: { x: number; y: number } | null) => {
    const box = area.current?.getBoundingClientRect();
    if (!box || shooting) return;
    const x = at ? at.x - box.left : box.width / 2;
    const y = at ? at.y - box.top : box.height / 2;
    let image: Blob | null = null;
    if (shot.on) {
      setShooting(true);
      await new Promise((r) => setTimeout(r, HIDE_MS));
      image = await shot.take(box);
      setShooting(false);
      setMissed(image === null);
    }
    setSpot({
      x: Math.round(x),
      y: Math.round(y),
      viewport: [Math.round(box.width), Math.round(box.height)],
      shot: image,
    });
  };

  return (
    <main className="relative h-dvh overflow-hidden bg-gray-100 font-sans leading-body text-ink">
      {/* 作品。右のレビュー欄に隠れないよう、その分だけ空ける */}
      <div
        className={`absolute inset-x-0 top-0 bottom-[46dvh] md:bottom-0 md:right-[424px] ${
          mobile ? "flex items-start justify-center overflow-auto p-3" : ""
        }`}
      >
        <div
          ref={area}
          className={`relative bg-white ${mobile ? "shrink-0 rounded border border-gray-300" : "h-full w-full"}`}
          style={mobile ? { width: MOBILE.w, height: MOBILE.h, maxWidth: "100%" } : undefined}
        >
          {src ? (
            // sandbox：作品が、この画面ごと別のページへ移ることだけを止める
            <iframe
              src={src}
              title={`${p?.title ?? "作品"}の画面`}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
              className="h-full w-full border-0"
            />
          ) : (
            // 枠に出せない作品は、自分で撮った写真の上に貼れる（写真は付けなくてもよい）
            <ShotBoard
              sheet={false}
              limits={shotLimits(review)}
              {...composer}
              onFree={() => setFree(true)}
              // 写真の上に貼るあいだは、右の場所なしの付箋を閉じる（付箋が2枚並ばないように）
              onShotChange={(has) => has && setFree(false)}
              onSave={(comment, at) => save(comment, at)}
            />
          )}
          {placing && (
            <div className={shooting ? "invisible" : ""}>
              <button
                type="button"
                aria-label="付箋を貼る場所を選ぶ"
                onClick={(e) => void onPlace(e)}
                className="absolute inset-0 cursor-crosshair bg-note/5 ring-2 ring-inset ring-note"
              />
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
                <PinForm
                  key={`${spot.x}-${spot.y}`}
                  spot={spot}
                  {...composer}
                  onCancel={() => setSpot(null)}
                  onSave={async (comment) => {
                    await save(comment, spot);
                    setSpot(null);
                  }}
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* レビュー欄（小窓と同じ見た目）。スマホでは下に出す */}
      <aside
        aria-label="レビュー"
        className="fixed inset-x-2 bottom-2 flex max-h-[45dvh] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xl md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:max-h-none md:w-[400px]"
      >
        <header className="flex items-center gap-1 border-b border-gray-200 px-1.5 py-1">
          <Link
            to={p ? `/projects/${p.slug}` : "/"}
            aria-label="作品のページに戻る"
            className="flex h-11 items-center gap-1 rounded px-2 text-sm font-bold hover:bg-gray-100"
          >
            <Icon name="chevronLeft" size={16} />
            学内フィードバック
          </Link>
          <span aria-hidden="true" className="text-gray-300">
            ｜
          </span>
          {p && (
            <a
              href={p.deploy_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 min-w-0 flex-1 items-center gap-1 text-sm font-bold hover:underline"
            >
              <span className="truncate">{p.title}</span>
              <Icon name="external" size={12} />
            </a>
          )}
        </header>

        {drag && (
          // つまんでいるあいだ、作品の上に貼られる印が指やマウスについてくる
          <span
            aria-hidden="true"
            className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-full"
            style={{ left: drag.x, top: drag.y }}
          >
            <PlaceMark n={pins.length + 1} size={34} />
          </span>
        )}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          {pins.length > 0 && <PinList reviewId={review.id} pins={pins} editable compact />}
          {free ? (
            <StickyComposer
              key={pins.length}
              className="self-center"
              {...composer}
              onCancel={() => setFree(false)}
              onSave={async (comment) => {
                await save(comment, null);
              }}
            />
          ) : (
            // 付箋の下の＋。枠に出せる作品は、押してから作品の上の場所を押す
            <button
              type="button"
              aria-label={src ? "付箋を貼る" : "付箋を書く"}
              title={src ? "作品の上を押して、付箋を貼る" : "付箋を書く"}
              aria-pressed={src ? placing : undefined}
              // 枠に出せる作品は、＋をつまんで作品の上に落としても貼れる
              style={src ? { touchAction: "none" } : undefined}
              onPointerDown={(e) => {
                if (!src) return;
                grab.current = { x: e.clientX, y: e.clientY, moved: false };
                e.currentTarget.setPointerCapture?.(e.pointerId);
              }}
              onPointerMove={(e) => {
                const g = grab.current;
                if (!g) return;
                if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return;
                if (!g.moved) {
                  g.moved = true;
                  setPlacing(true);
                  setSpot(null);
                }
                setDrag({ x: e.clientX, y: e.clientY });
              }}
              onPointerUp={(e) => {
                const g = grab.current;
                grab.current = null;
                if (!g?.moved) return;
                dropped.current = true;
                setDrag(null);
                const box = area.current?.getBoundingClientRect();
                const inside =
                  box &&
                  e.clientX >= box.left &&
                  e.clientX <= box.right &&
                  e.clientY >= box.top &&
                  e.clientY <= box.bottom;
                if (inside) void placeAt({ x: e.clientX, y: e.clientY });
                else setPlacing(false);
              }}
              onPointerCancel={() => {
                grab.current = null;
                setDrag(null);
              }}
              onClick={() => {
                if (dropped.current) {
                  dropped.current = false;
                  return;
                }
                if (src) {
                  setPlacing(!placing);
                  setSpot(null);
                } else setFree(true);
              }}
              className={`flex h-11 shrink-0 items-center justify-center rounded-md border-2 border-dashed border-note text-ink transition-colors ${
                placing ? "bg-note" : "hover:bg-note-light"
              }`}
            >
              <Icon name="plus" size={20} />
            </button>
          )}
          {src && (
            <button
              type="button"
              onClick={() => {
                setFree(!free);
                setPlacing(false);
                setSpot(null);
              }}
              className="self-center text-hint text-gray-600 underline-offset-2 hover:underline"
            >
              {free ? "作品の上に貼る" : "場所を決めずに書く"}
            </button>
          )}
          {(shot.error || missed || add.data === false) && (
            <p role="status" className="text-hint text-gray-600">
              {add.data === false
                ? "付箋は貼れましたが、写真は送れませんでした"
                : missed
                  ? "画面の写真を撮れませんでした。付箋はそのまま貼れます"
                  : shot.error}
            </p>
          )}
        </div>

        <div
          role="toolbar"
          aria-label="付箋の道具"
          className="flex items-center justify-end gap-1 border-t border-gray-200 p-2"
        >
          {src && (
            <div className="mr-auto hidden items-center gap-1 md:flex">
              <ToolButton
                icon="monitor"
                label="パソコンの大きさで見る"
                pressed={!mobile}
                onClick={() => {
                  setMobile(false);
                  setSpot(null);
                }}
              />
              <ToolButton
                icon="phone"
                label="スマホの大きさで見る"
                pressed={mobile}
                onClick={() => {
                  setMobile(true);
                  setSpot(null);
                }}
              />
            </div>
          )}
          {src && shot.supported && !shot.on && (
            <ToolButton
              icon="camera"
              label="画面の写真も付ける"
              onClick={() => void shot.start()}
            />
          )}
          <ReviewLink review={review} />
        </div>
      </aside>
    </main>
  );
}
