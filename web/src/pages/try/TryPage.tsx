import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link, useParams } from "react-router-dom";
import type { MyReview } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { PushPin } from "../../components/StickyPaper";
import { frameUrl } from "../../features/overlay/frame";
import { canUseMiniWindow } from "../../features/overlay/miniWindow";
import { useOverlayPins } from "../../features/overlay/useOverlayPins";
import { useTabShot } from "../../features/overlay/useTabShot";
import { pinRatio } from "../../features/reviews/PinPlace";
import { StickyComposer } from "../../features/reviews/StickyComposer";
import { useReview, useStartedReview } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";
import { MiniReview } from "./MiniReview";

/**
 * S-19 作品の上から付箋を貼る。作品にスクリプトを入れていなくても使える。
 * 小窓が使えるパソコンのブラウザは小窓の形、ほかは作品を枠の中に出す形（docs/06_widget.md の1.1）。
 * 枠に出せない作品でも、場所なしの付箋なら書ける
 */
export function TryPage() {
  const { slug = "" } = useParams();
  const { draft, error: startError } = useStartedReview(slug);
  const { data: review, error } = useReview(draft?.id);

  if (review) {
    return canUseMiniWindow() ? (
      <MiniReview review={review} slug={slug} />
    ) : (
      <Overlay review={review} slug={slug} />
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

interface Spot {
  x: number;
  y: number;
  viewport: [number, number];
  shot: Blob | null;
}

/** 付箋の層や番号が写真に入らないよう、消してから画面に反映されるまで待つ時間 */
const HIDE_MS = 250;

/** スマホの大きさで見るときの枠（iPhoneのよくある大きさ） */
const MOBILE = { w: 390, h: 844 };

function Overlay({ review, slug }: { review: MyReview; slug: string }) {
  const pins = review.pins ?? [];
  const src = frameUrl(review.project?.deploy_url ?? "");
  const { add, remove } = useOverlayPins(review.id);
  const shot = useTabShot();
  const area = useRef<HTMLDivElement>(null);
  const [pinning, setPinning] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  // 場所を決めずに書いている付箋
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
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-200 bg-white px-3 py-2">
        <Link
          to={`/projects/${slug}`}
          aria-label="作品のページに戻る"
          className="flex h-11 w-11 items-center justify-center rounded hover:bg-gray-100"
        >
          <Icon name="chevronLeft" />
        </Link>
        <h1 className="min-w-0 flex-1 truncate font-bold">{review.project?.title ?? "作品"}</h1>
        <Link to={`/reviews/${review.id}/edit`} className="btn btn-outline px-4 text-sm">
          レビューを仕上げる{pins.length > 0 && `（付箋${pins.length}枚）`}
        </Link>
      </header>

      <div
        className={`flex min-h-0 flex-1 ${mobile ? "items-start justify-center overflow-auto bg-gray-100 p-3" : ""}`}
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
            <div className="flex flex-col items-start gap-3 p-6">
              <p>
                この作品はここに出せません。作品のサイトを開いて使い、気になったことを付箋に書いてください。
              </p>
              <a
                href={review.project?.deploy_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline"
              >
                作品のサイトを開く
                <Icon name="external" size={14} />
              </a>
            </div>
          )}
          {pinning && (
            <div className={shooting ? "invisible" : ""}>
              <button
                type="button"
                aria-label="付箋を貼る場所を選ぶ"
                onClick={(e) => void onPlace(e)}
                className="absolute inset-0 cursor-crosshair bg-note/10 ring-4 ring-inset ring-note"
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
                      <PushPin n={i + 1} />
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
          {free && !pinning && (
            <div className="absolute inset-x-3 bottom-3 mx-auto max-w-sm">
              <StickyComposer
                key={pins.length}
                noPlace
                {...composer}
                onCancel={() => setFree(false)}
                onSave={async (comment) => {
                  await save(comment, null);
                  setFree(!src);
                }}
              />
            </div>
          )}
        </div>
      </div>

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-gray-200 bg-white px-3 py-2">
        {src && (
          <button
            type="button"
            aria-pressed={pinning}
            onClick={() => {
              setPinning(!pinning);
              setSpot(null);
              setFree(false);
            }}
            className={`btn ${pinning ? "btn-ink" : "btn-brand"}`}
          >
            <Icon name="pin" />
            {pinning ? "操作に戻る" : "付箋を貼る"}
          </button>
        )}
        {!pinning && !free && (
          <button type="button" onClick={() => setFree(true)} className="btn btn-outline text-sm">
            場所を決めずに書く
          </button>
        )}
        {src && (
          <div role="group" aria-label="表示の大きさ" className="flex gap-1">
            {[
              { label: "パソコン", on: !mobile },
              { label: "スマホ", on: mobile },
            ].map(({ label, on }) => (
              <button
                key={label}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setMobile(label === "スマホ");
                  setSpot(null);
                }}
                className={`btn min-h-11 px-3 text-sm ${on ? "btn-ink" : "btn-outline"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {src && shot.supported && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="check"
              checked={shot.on}
              onChange={() => (shot.on ? shot.stop() : void shot.start())}
            />
            画面の写真も付ける
          </label>
        )}
        <p role="status" className="min-w-0 text-hint text-gray-600">
          {add.data === false
            ? "付箋は貼れましたが、写真は送れませんでした"
            : pinning
              ? "気になる場所を押してください"
              : "作品を使ってみて、気になったら付箋を貼ってください"}
        </p>
        {pinning && pins.length > 0 && (
          <button
            type="button"
            disabled={remove.isPending}
            onClick={() => {
              const last = pins[pins.length - 1];
              if (last) remove.mutate(last.id);
            }}
            className="min-h-11 text-sm text-danger underline disabled:opacity-50"
          >
            最後の付箋をはがす
          </button>
        )}
        <FormAlert message={shot.error ?? formMessage(remove.error)} />
        <a
          href={review.project?.deploy_url}
          target="_blank"
          rel="noopener noreferrer"
          className="link flex sm:ml-auto min-h-11 items-center gap-1 text-sm"
        >
          作品のサイトを開く
          <Icon name="external" size={14} />
        </a>
      </footer>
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

/** 押した場所に押しピンを立て、その近くに付箋を書く欄を出す */
function PinForm({ spot, ...props }: PinFormProps) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!spot.shot) return;
    const url = URL.createObjectURL(spot.shot);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [spot.shot]);

  // 下の方を押したときは、枠からはみ出さないよう上に出す
  const below = spot.y < spot.viewport[1] / 2;
  return (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
        style={{ left: spot.x, top: spot.y }}
      >
        <PushPin n={props.n} />
      </span>
      <div
        className="absolute flex w-72 max-w-[calc(100%-1rem)] flex-col gap-2"
        style={{
          left: `clamp(0.5rem, ${spot.x}px, max(0.5rem, calc(100% - 18.5rem)))`,
          ...(below ? { top: spot.y + 12 } : { bottom: spot.viewport[1] - spot.y + 40 }),
        }}
      >
        <StickyComposer {...props} />
        {preview && (
          <img
            src={preview}
            alt="いっしょに送る写真"
            className="max-h-28 self-start rounded border border-gray-300"
          />
        )}
      </div>
    </>
  );
}
