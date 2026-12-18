import { useCallback, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router-dom";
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
import { FloatingNote } from "./FloatingNote";
import type { Spot } from "./PinForm";
import { ShotBoard } from "./ShotBoard";

/**
 * スマートフォンの枠の形（docs/05_screens.md の S-19「スマートフォンの枠の形」）。
 * 作品を画面いっぱいに出し、レビュー欄と付箋の一覧は出さない。浮かべたボタンを押したときだけ付箋モードにする。
 * 付箋モードに入るとき、抜けるときも枠（iframe）は作り直さない。作品の操作の続きを残すため、
 * 枠はいつも同じ場所に置き、上に層とボタンを重ねるだけにする
 */

/** 付箋の層や印が写真に入らないよう、消してから画面に反映されるまで待つ時間 */
const HIDE_MS = 250;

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
  const area = useRef<HTMLDivElement>(null);
  const [placing, setPlacing] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [spot, setSpot] = useState<Spot | null>(null);
  const [free, setFree] = useState(false);
  const [menu, setMenu] = useState(false);
  const [missed, setMissed] = useState(false);

  const n = pins.length + 1;
  const composer = { n, busy: add.isPending, error: formMessage(add.error) };

  const save = async (comment: string, at: Spot | null) => {
    await add.mutateAsync({
      comment,
      page_xy: at ? [at.x, at.y] : [0, 0],
      viewport: at ? at.viewport : [0, 0],
      shot: at?.shot ?? null,
    });
  };

  const stopPlacing = useCallback(() => {
    setPlacing(false);
    setSpot(null);
  }, []);

  const onPlace = async (e: MouseEvent) => {
    const box = area.current?.getBoundingClientRect();
    if (!box || shooting) return;
    const x = e.detail === 0 ? box.width / 2 : e.clientX - box.left;
    const y = e.detail === 0 ? box.height / 2 : e.clientY - box.top;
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
      {/* 作品。いつも同じ場所に置き、作り直さない */}
      <div ref={area} className="absolute inset-0">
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
            {...composer}
            onFree={() => setFree(true)}
            onSave={(comment, at) => save(comment, at)}
            extra={openWork}
          />
        )}
        {src && placing && (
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
                <PlaceMark n={n} />
              </span>
            )}
          </div>
        )}
      </div>

      {/* 付箋モードの案内。写真を撮るあいだは消す */}
      {src && placing && !spot && (
        <div
          className={`fixed inset-x-2 top-2 z-20 flex items-center gap-1 rounded-full bg-ink py-1 pl-4 pr-1 text-white shadow-lg ${
            shooting ? "invisible" : ""
          }`}
        >
          <p role="status" className="min-w-0 flex-1 text-sm font-bold">
            付箋を貼りたい場所を押してください
          </p>
          <button
            type="button"
            aria-label="メニュー"
            onClick={() => setMenu(true)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-lg font-bold hover:bg-white/10"
          >
            …
          </button>
          <button
            type="button"
            aria-label="やめる"
            onClick={stopPlacing}
            className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-white/10"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
      )}

      {!shooting && !spot && !free && !menu && (
        <FloatingNote
          count={pins.length}
          active={placing}
          onPress={() => {
            // 枠に出せない作品は、写真の上を押して貼るので、ボタンはメニューを開く
            if (!src) setMenu(true);
            else if (placing) stopPlacing();
            else setPlacing(true);
          }}
          onLongPress={() => setMenu(true)}
          sendTo={`/reviews/${review.id}/edit`}
        />
      )}

      {spot && (
        <BottomSheet label={`付箋${n}を書く`} onClose={() => setSpot(null)}>
          <StickyComposer
            key={`${spot.x}-${spot.y}`}
            className="self-center"
            {...composer}
            // 取り消したら、付箋モードのまま場所を選び直せる
            onCancel={() => setSpot(null)}
            onSave={async (comment) => {
              await save(comment, spot);
              // 貼ったら、作品をふつうに使える状態に戻す
              stopPlacing();
            }}
          />
        </BottomSheet>
      )}

      {free && (
        <BottomSheet label={`付箋${n}を書く（場所なし）`} onClose={() => setFree(false)}>
          <p className="text-center text-hint text-gray-600">場所を決めずに書く付箋です</p>
          <StickyComposer
            key={pins.length}
            className="self-center"
            {...composer}
            onCancel={() => setFree(false)}
            onSave={async (comment) => {
              await save(comment, null);
              setFree(false);
            }}
          />
        </BottomSheet>
      )}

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
            <button
              type="button"
              onClick={() => {
                setMenu(false);
                stopPlacing();
                setFree(true);
              }}
              className="flex min-h-12 items-center gap-3 rounded px-2 text-left hover:bg-gray-100"
            >
              <Icon name="pen" size={18} />
              場所を決めずに書く
            </button>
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

      {status && !placing && !spot && !free && !menu && (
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
