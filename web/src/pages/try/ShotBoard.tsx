import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Icon } from "../../components/Icon";
import { PlaceMark } from "../../components/StickyPaper";
import {
  prepareShot,
  ShotTooLargeError,
  ShotUnreadableError,
  type PreparedShot,
  type ShotLimits,
} from "../../features/overlay/shotFile";
import { StickyComposer } from "../../features/reviews/StickyComposer";
import { BottomSheet } from "./BottomSheet";
import { PinForm, type Spot } from "./PinForm";

/**
 * 枠に出せない作品で、レビュアーが撮ったスクリーンショットの上に付箋を貼る
 * （docs/05_screens.md の S-19「枠に出せない作品の写真」）。写真は付けなくてもよい。
 * 写真の上の場所は、送る写真の左上からのpxで残す
 */

interface Props {
  limits: ShotLimits;
  /** 次に貼る付箋の番号 */
  n: number;
  busy: boolean;
  error: string | null;
  /** 付箋を貼る。spot の座標と大きさは送る写真のpx */
  onSave: (comment: string, spot: Spot) => Promise<void>;
  /** 場所を決めずに書く */
  onFree: () => void;
  /** スマートフォン：付箋を書く欄を下から出す */
  sheet: boolean;
  /** 写真を選んだとき、やめたとき */
  onShotChange?: (has: boolean) => void;
  /** 写真を選ぶ前の案内に足すもの（スマートフォンの「作品を新しいタブで開く」など） */
  extra?: ReactNode;
}

interface Placed {
  /** 写真の幅と高さに対する割合 */
  x: number;
  y: number;
  n: number;
}

export function ShotBoard({
  limits,
  n,
  busy,
  error,
  onSave,
  onFree,
  onShotChange,
  sheet,
  extra,
}: Props) {
  const [shot, setShot] = useState<PreparedShot | null>(null);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // 押した場所（表示している写真の上のpx）
  const [spot, setSpot] = useState<Spot | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const picture = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      if (shot) URL.revokeObjectURL(shot.url);
    },
    [shot],
  );

  const choose = () => input.current?.click();

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setReading(true);
    setProblem(null);
    try {
      const next = await prepareShot(file, limits);
      setShot(next);
      onShotChange?.(true);
      setPlaced([]);
      setSpot(null);
    } catch (err) {
      setProblem(
        err instanceof ShotTooLargeError
          ? "写真が大きすぎます。別の写真を選んでください"
          : err instanceof ShotUnreadableError
            ? err.message
            : "この写真は読めませんでした",
      );
    } finally {
      setReading(false);
    }
  };

  const onPlace = (e: MouseEvent) => {
    const box = picture.current?.getBoundingClientRect();
    if (!box || !shot || box.width === 0) return;
    const x = e.detail === 0 ? box.width / 2 : e.clientX - box.left;
    const y = e.detail === 0 ? box.height / 2 : e.clientY - box.top;
    setSpot({
      x: Math.round(x),
      y: Math.round(y),
      viewport: [Math.round(box.width), Math.round(box.height)],
      shot: shot.blob,
    });
  };

  const save = async (comment: string) => {
    if (!spot || !shot) return;
    const rx = spot.x / spot.viewport[0];
    const ry = spot.y / spot.viewport[1];
    await onSave(comment, {
      x: Math.round(rx * shot.width),
      y: Math.round(ry * shot.height),
      viewport: [shot.width, shot.height],
      shot: shot.blob,
    });
    setPlaced((p) => [...p, { x: rx, y: ry, n }]);
    setSpot(null);
  };

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      aria-label="スクリーンショットを選ぶ"
      className="hidden"
      onChange={(e) => void onFile(e)}
    />
  );

  if (!shot) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 overflow-y-auto p-6 text-center">
        {fileInput}
        <p className="text-gray-700">
          この作品はここに出せません。作品名から開いて使ってください。
        </p>
        <p className="max-w-sm text-hint text-gray-600">
          自分で撮ったスクリーンショットがあれば、その上に付箋を貼れます。なくても付箋は書けます。
        </p>
        <div className="flex w-full max-w-xs flex-col gap-2">
          <button type="button" onClick={choose} disabled={reading} className="btn btn-brand">
            <Icon name="camera" size={18} />
            {reading ? "写真を読んでいます" : "スクリーンショットから貼る"}
          </button>
          <button type="button" onClick={onFree} className="btn btn-outline">
            場所を決めずに書く
          </button>
          {extra}
        </div>
        {problem && (
          <p role="alert" className="text-hint text-red-700">
            {problem}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-gray-100">
      {fileInput}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 bg-white px-3 py-2 text-hint">
        <p className="min-w-0 flex-1 text-gray-700">
          写真は作品の作者と、AIが画面を読み取るために送られます。写ってはいけないものがないか確かめてください。
        </p>
        <button type="button" onClick={choose} className="link shrink-0">
          別の写真にする
        </button>
        <button
          type="button"
          onClick={() => {
            setShot(null);
            setSpot(null);
            onShotChange?.(false);
            onFree();
          }}
          className="link shrink-0"
        >
          写真をやめる
        </button>
      </div>
      {problem && (
        <p role="alert" className="bg-white px-3 pb-2 text-hint text-red-700">
          {problem}
        </p>
      )}
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <div ref={picture} className="relative mx-auto" style={{ maxWidth: shot.width }}>
          <img
            src={shot.url}
            alt="選んだスクリーンショット"
            className="block h-auto w-full select-none shadow"
            draggable={false}
          />
          <button
            type="button"
            aria-label="写真の上の、付箋を貼る場所を選ぶ"
            onClick={onPlace}
            className="absolute inset-0 cursor-crosshair ring-2 ring-inset ring-note/60"
          />
          {placed.map((p) => (
            <span
              key={p.n}
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
              style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
            >
              <PlaceMark n={p.n} size={34} />
            </span>
          ))}
          {spot && !sheet && (
            <PinForm
              key={`${spot.x}-${spot.y}`}
              spot={spot}
              n={n}
              busy={busy}
              error={error}
              onCancel={() => setSpot(null)}
              onSave={save}
            />
          )}
          {spot && sheet && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-full"
              style={{ left: spot.x, top: spot.y }}
            >
              <PlaceMark n={n} />
            </span>
          )}
        </div>
      </div>
      {spot && sheet && (
        <BottomSheet label={`付箋${n}を書く`} onClose={() => setSpot(null)}>
          <StickyComposer
            key={`${spot.x}-${spot.y}`}
            className="self-center"
            n={n}
            busy={busy}
            error={error}
            onCancel={() => setSpot(null)}
            onSave={save}
          />
        </BottomSheet>
      )}
    </div>
  );
}
