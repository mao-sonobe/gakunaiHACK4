import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import type { MyReview } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { Icon, type IconName } from "../../components/Icon";
import { PlaceMark } from "../../components/StickyPaper";
import { frameUrl } from "../../features/overlay/frame";
import { clearLaunch, peekLaunch, useFrameCheck } from "../../features/overlay/launch";
import { canUseMiniWindow } from "../../features/overlay/miniWindow";
import { useOverlayPins } from "../../features/overlay/useOverlayPins";
import { useTabShot } from "../../features/overlay/useTabShot";
import { pinRatio } from "../../features/reviews/PinPlace";
import { StickyComposer } from "../../features/reviews/StickyComposer";
import { useReview, useStartedReview } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";
import { MiniReview } from "./MiniReview";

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
  const frame = useFrameCheck(slug, review?.project?.deploy_url, review !== undefined && !launch);

  if (review && (launch || !frame.isPending)) {
    const mini = launch ? launch.mode === "mini" : canUseMiniWindow() && frame.data === false;
    return mini ? (
      <MiniReview review={review} slug={slug} pip={launch?.pip ?? null} />
    ) : (
      <Overlay
        review={review}
        slug={slug}
        frameable={launch ? true : frame.data !== false}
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

/** 上の帯。「学内フィードバック｜作品名」。作品名を押すと作品のサイトが開く */
export function WorkBar({ review, right }: { review: MyReview; right?: ReactNode }) {
  const p = review.project;
  return (
    <header className="flex items-center gap-2 border-b border-gray-200 bg-white px-2 py-1.5">
      <Link
        to={p ? `/projects/${p.slug}` : "/"}
        aria-label="作品のページに戻る"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded hover:bg-gray-100"
      >
        <Icon name="chevronLeft" />
      </Link>
      <p className="flex min-w-0 flex-1 items-center gap-2 font-bold">
        <span className="hidden shrink-0 sm:inline">学内フィードバック</span>
        <span aria-hidden="true" className="hidden text-gray-300 sm:inline">
          ｜
        </span>
        {p ? (
          <a
            href={p.deploy_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-11 min-w-0 items-center gap-1 hover:underline"
          >
            <span className="truncate">{p.title}</span>
            <Icon name="external" size={13} />
          </a>
        ) : (
          <span className="truncate">作品</span>
        )}
      </p>
      {right}
    </header>
  );
}

/** 付箋を見直す画面へのリンク。付箋の枚数を出す */
export function ReviewLink({ review, onClick }: { review: MyReview; onClick?: () => void }) {
  const n = review.pins?.length ?? 0;
  return (
    <Link
      to={`/reviews/${review.id}/edit`}
      onClick={onClick}
      aria-label={`付箋を見直す（${n}枚）`}
      className="flex h-11 items-center gap-1.5 rounded-full bg-note px-4 font-bold text-ink hover:bg-note-light"
    >
      <Icon name="note" size={16} />
      {n}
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

interface Spot {
  x: number;
  y: number;
  viewport: [number, number];
  shot: Blob | null;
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

/** 枠の形（同じタブ）。スマホ、共有できないパソコン、小窓が使えないブラウザもこの形 */
function Overlay({ review, frameable, stream, shareError }: OverlayProps) {
  const pins = review.pins ?? [];
  const url = frameUrl(review.project?.deploy_url ?? "");
  const src = frameable ? url : null;
  const { add } = useOverlayPins(review.id);
  const shot = useTabShot(stream, shareError);
  const area = useRef<HTMLDivElement>(null);
  const [placing, setPlacing] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  // 場所を決めずに書いている付箋。枠に出せない作品は、はじめから出す
  const [free, setFree] = useState(!src);
  const [mobile, setMobile] = useState(false);
  // 同じ画面に続けて貼ることが多いので、前に書いた画面を残しておく
  const [pagePath, setPagePath] = useState("/");

  const save = async (comment: string, at: Spot | null) => {
    await add.mutateAsync({
      comment,
      page_path: pagePath,
      page_xy: at ? [at.x, at.y] : [0, 0],
      viewport: at ? at.viewport : [0, 0],
      shot: at?.shot ?? null,
    });
  };
  const composer = {
    n: pins.length + 1,
    pagePath,
    onPagePath: setPagePath,
    busy: add.isPending,
    error: formMessage(add.error),
  };

  const onPlace = async (e: MouseEvent) => {
    const box = area.current?.getBoundingClientRect();
    if (!box || shooting) return;
    // キーボードで押したとき（detailが0）は、場所がないので中央にする
    const x = e.detail === 0 ? box.width / 2 : e.clientX - box.left;
    const y = e.detail === 0 ? box.height / 2 : e.clientY - box.top;
    let image: Blob | null = null;
    if (shot.on) {
      setShooting(true);
      await new Promise((r) => setTimeout(r, HIDE_MS));
      image = await shot.take(box);
      setShooting(false);
    }
    setSpot({
      x: Math.round(x),
      y: Math.round(y),
      viewport: [Math.round(box.width), Math.round(box.height)],
      shot: image,
    });
  };

  return (
    <main className="flex h-dvh flex-col bg-gray-50 font-sans leading-body text-ink">
      <WorkBar review={review} right={<ReviewLink review={review} />} />

      <div
        className={`relative flex min-h-0 flex-1 ${mobile ? "items-start justify-center overflow-auto bg-gray-100 p-3" : ""}`}
      >
        <div
          ref={area}
          className={`relative bg-white ${mobile ? "shrink-0 rounded border border-gray-300" : "min-h-0 flex-1"}`}
          style={mobile ? { width: MOBILE.w, height: MOBILE.h, maxWidth: "100%" } : undefined}
        >
          {src ? (
            // sandbox：作品が、この画面ごと別のページへ移ることだけを止める
            <iframe
              src={src}
              title={`${review.project?.title ?? "作品"}の画面`}
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
              className="h-full w-full border-0"
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-gray-600">
              <p>この作品はここに出せません。上の作品名から開いて使ってください。</p>
            </div>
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
        {free && !placing && (
          <div className="absolute bottom-20 left-1/2 -translate-x-1/2">
            <StickyComposer
              key={pins.length}
              {...composer}
              onCancel={() => setFree(false)}
              onSave={async (comment) => {
                await save(comment, null);
              }}
            />
          </div>
        )}

        <div
          role="toolbar"
          aria-label="付箋の道具"
          className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full border border-gray-200 bg-white p-1 shadow-lg"
        >
          {src && (
            <ToolButton
              icon="cursor"
              label="作品を操作する"
              pressed={!placing}
              onClick={() => {
                setPlacing(false);
                setSpot(null);
              }}
            />
          )}
          <ToolButton
            icon="plus"
            label={src ? "付箋を貼る" : "付箋を書く"}
            pressed={src ? placing : free}
            onClick={() => {
              if (src) {
                setPlacing(!placing);
                setSpot(null);
                setFree(false);
              } else setFree(!free);
            }}
          />
          {src && (
            <>
              <span aria-hidden="true" className="mx-1 h-6 w-px bg-gray-200" />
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
              {shot.supported && !shot.on && (
                <ToolButton
                  icon="camera"
                  label="画面の写真も付ける"
                  onClick={() => void shot.start()}
                />
              )}
            </>
          )}
        </div>
      </div>
      {(shot.error || add.data === false) && (
        <div className="pointer-events-none fixed inset-x-0 top-16 flex justify-center">
          <p role="status" className="rounded-full bg-ink px-4 py-2 text-sm text-white shadow">
            {add.data === false ? "付箋は貼れましたが、写真は送れませんでした" : shot.error}
          </p>
        </div>
      )}
    </main>
  );
}

interface PinFormProps {
  spot: Spot;
  n: number;
  pagePath: string;
  onPagePath: (path: string) => void;
  busy: boolean;
  error: string | null;
  onSave: (comment: string) => Promise<void>;
  onCancel: () => void;
}

/** 押した場所に印を立て、そのすぐ横に黄色い付箋を出す（Figmaのコメントと同じ） */
function PinForm({ spot, ...props }: PinFormProps) {
  // 下の方を押したときは、枠からはみ出さないよう上に出す
  const below = spot.y < spot.viewport[1] / 2;
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
        style={{ left: spot.x, top: spot.y }}
      >
        <PlaceMark n={props.n} />
      </span>
      <div
        className="absolute"
        style={{
          left: `clamp(0.5rem, ${spot.x + 18}px, max(0.5rem, calc(100% - 18.5rem)))`,
          ...(below ? { top: spot.y - 20 } : { bottom: spot.viewport[1] - spot.y }),
        }}
      >
        <StickyComposer {...props} />
      </div>
    </>
  );
}
