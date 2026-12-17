import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import type { MyReview } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { PushPin } from "../../components/StickyPaper";
import { openMiniWindow } from "../../features/overlay/miniWindow";
import { useOverlayPins } from "../../features/overlay/useOverlayPins";
import { useWorkTab, type Frame } from "../../features/overlay/useWorkTab";
import { PinList } from "../../features/reviews/PinList";
import { StickyComposer } from "../../features/reviews/StickyComposer";
import { formMessage } from "../../lib/errors";

/**
 * S-19 小窓の形（パソコンのChromeとEdge）。作品はふつうのタブで開き、
 * レビューの小窓を上に浮かべて付箋を書く。作品のタブを共有すれば、その画面の上に貼れる（docs/06_widget.md の1.1）
 */
export function MiniReview({ review, slug }: { review: MyReview; slug: string }) {
  const [pip, setPip] = useState<Window | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const pins = review.pins ?? [];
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

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-5 px-5 py-10 font-sans leading-body text-ink">
      <Link to={`/projects/${slug}`} className="link flex items-center gap-1 self-start text-sm">
        <Icon name="chevronLeft" size={16} />
        作品のページに戻る
      </Link>
      <h1 className="text-2xl font-black">{title}を使ってレビューする</h1>
      {pip ? (
        <p role="status" className="card p-5">
          小窓でレビューしています。作品のタブで使いながら、気になったら小窓で付箋を書いてください。
        </p>
      ) : (
        <>
          <ol className="card flex list-decimal flex-col gap-2 p-5 pl-10">
            <li>「小窓でレビューを始める」を押すと、レビューの小窓がほかの画面の上に浮かびます</li>
            <li>小窓から作品を新しいタブで開き、ふつうに使います</li>
            <li>気になったら、小窓で付箋を書きます</li>
          </ol>
          <p className="text-hint text-gray-600">
            作品のタブを共有すると、小窓に作品の画面が映り、押した場所と画面の写真も付箋に残せます。共有しなくても付箋は書けます。共有した画面は送らず、付箋を貼るときに止めた1枚だけを送ります。
          </p>
          <Button onClick={() => void open()} className="self-start">
            <Icon name="pin" />
            小窓でレビューを始める
          </Button>
        </>
      )}
      <FormAlert message={error} />
      <a
        href={review.project?.deploy_url}
        target="_blank"
        rel="noopener noreferrer"
        className="link flex items-center gap-1 self-start text-sm"
      >
        作品のサイトを開く
        <Icon name="external" size={14} />
      </a>
      <Link to={`/reviews/${review.id}/edit`} className="btn btn-outline self-start px-4">
        レビューを仕上げる{pins.length > 0 && `（付箋${pins.length}枚）`}
      </Link>
      {pip &&
        createPortal(
          <MiniWindow
            review={review}
            onBack={() => window.focus()}
            onFinish={() => {
              navigate(`/reviews/${review.id}/edit`);
              pip.close();
              window.focus();
            }}
          />,
          pip.document.body,
        )}
    </main>
  );
}

interface Spot {
  x: number;
  y: number;
  frame: Frame;
}

/** 書いている付箋。spot が null なら場所なし */
interface Draft {
  spot: Spot | null;
}

interface MiniWindowProps {
  review: MyReview;
  onBack: () => void;
  onFinish: () => void;
}

/** 小窓の中身 */
function MiniWindow({ review, onBack, onFinish }: MiniWindowProps) {
  const pins = review.pins ?? [];
  const tab = useWorkTab();
  const { add } = useOverlayPins(review.id);
  const video = useRef<HTMLVideoElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  // 同じ画面に続けて貼ることが多いので、前に書いた画面を残しておく
  const [pagePath, setPagePath] = useState("/");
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

  const onPick = async (e: MouseEvent<HTMLButtonElement>) => {
    const el = video.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    // キーボードで押したとき（detailが0）は、場所がないので中央にする
    const keyboard = e.detail === 0 || box.width === 0 || box.height === 0;
    const rx = keyboard ? 0.5 : (e.clientX - box.left) / box.width;
    const ry = keyboard ? 0.5 : (e.clientY - box.top) / box.height;
    const frame = await tab.freeze(el);
    setDraft({
      spot: {
        x: Math.round(Math.min(1, Math.max(0, rx)) * frame.width),
        y: Math.round(Math.min(1, Math.max(0, ry)) * frame.height),
        frame,
      },
    });
  };

  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-3 py-1.5">
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-11 items-center gap-1 text-sm font-bold text-brand"
        >
          <Icon name="chevronLeft" size={16} />
          学内フィードバックに戻る
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <h1 className="font-bold">{review.project?.title ?? "作品"}</h1>
        <a
          href={review.project?.deploy_url}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-outline flex items-center justify-center gap-1"
        >
          作品を新しいタブで開く
          <Icon name="external" size={14} />
        </a>

        {spot ? (
          <div className="relative">
            {spot.frame.url ? (
              <img
                src={spot.frame.url}
                alt="付箋を貼るときに止めた画面"
                className="w-full rounded border border-gray-300"
              />
            ) : (
              <div className="aspect-video w-full rounded border border-gray-300 bg-gray-100" />
            )}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
              style={{
                left: `${(spot.x / Math.max(1, spot.frame.width)) * 100}%`,
                top: `${(spot.y / Math.max(1, spot.frame.height)) * 100}%`,
              }}
            >
              <PushPin n={pins.length + 1} />
            </span>
          </div>
        ) : tab.stream ? (
          !draft && (
            <>
              <button
                type="button"
                aria-label="作品の画面。押すと、その場所に付箋を貼れます"
                onClick={(e) => void onPick(e)}
                className="cursor-crosshair overflow-hidden rounded border border-gray-300"
              >
                <video ref={video} autoPlay muted playsInline className="block w-full" />
              </button>
              <p className="text-hint text-gray-600">
                気になったら、上の画面の気になった場所を押してください。
              </p>
            </>
          )
        ) : (
          !draft && (
            <div className="flex flex-col gap-1.5 rounded border border-dashed border-gray-300 p-3">
              <button type="button" onClick={() => void tab.start()} className="btn btn-outline">
                作品のタブを共有する（なくてもよい）
              </button>
              <p className="text-hint text-gray-600">
                共有すると、ここに作品の画面が映り、押した場所と画面の写真も付箋に残せます。
              </p>
            </div>
          )
        )}

        {draft ? (
          <StickyComposer
            key={pins.length}
            n={pins.length + 1}
            noPlace={!spot}
            pagePath={pagePath}
            onPagePath={setPagePath}
            busy={add.isPending}
            error={formMessage(add.error)}
            onCancel={() => setDraft(null)}
            onSave={async (comment) => {
              await add.mutateAsync({
                comment,
                page_path: pagePath,
                page_xy: spot ? [spot.x, spot.y] : [0, 0],
                viewport: spot ? [spot.frame.width, spot.frame.height] : [0, 0],
                shot: spot?.frame.shot ?? null,
              });
              setDraft(null);
            }}
          />
        ) : (
          <button type="button" onClick={() => setDraft({ spot: null })} className="btn btn-ink">
            <Icon name="pin" />
            {tab.stream ? "場所を決めずに付箋を書く" : "付箋を書く"}
          </button>
        )}

        <p role="status" className="text-hint text-gray-600">
          {add.data === false ? "付箋は貼れましたが、写真は送れませんでした" : ""}
        </p>
        <FormAlert message={tab.error} />

        {pins.length > 0 && <PinList reviewId={review.id} pins={pins} editable />}

        <div className="mt-auto flex flex-col gap-2 pt-2">
          {tab.stream && (
            <button type="button" onClick={tab.stop} className="link self-start text-sm">
              共有をやめる
            </button>
          )}
          <Button variant="secondary" onClick={onFinish}>
            レビューを仕上げる{pins.length > 0 && `（付箋${pins.length}枚）`}
          </Button>
        </div>
      </div>
    </div>
  );
}
