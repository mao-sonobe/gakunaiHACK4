import type { WriterPin } from "../../api/types";
import { PlaceMark } from "../../components/StickyPaper";
import { PinNumber } from "../../components/Thumbnail";

/** 画面のどこに貼ったか（0〜1）。画面の大きさが分からない付箋はnull */
export function pinRatio(pin: WriterPin): { x: number; y: number } | null {
  if (!pin.viewport_w || !pin.viewport_h) return null;
  const x = ((pin.page_x ?? 0) - (pin.scroll_x ?? 0)) / pin.viewport_w;
  const y = ((pin.page_y ?? 0) - (pin.scroll_y ?? 0)) / pin.viewport_h;
  return x >= 0 && x <= 1 && y >= 0 && y <= 1 ? { x, y } : null;
}

/** 「画面の右上」のような言葉にする */
export function placeLabel({ x, y }: { x: number; y: number }): string {
  const col = x < 1 / 3 ? "左" : x > 2 / 3 ? "右" : "";
  const row = y < 1 / 3 ? "上" : y > 2 / 3 ? "下" : "";
  return `画面の${col + row === "" ? "中央" : col + row}あたり`;
}

/** 付箋を貼った画面の画像に番号を重ねる。画像がなければ、場所を言葉で出す */
export function PinPlace({ pin, n }: { pin: WriterPin; n: number }) {
  const at = pinRatio(pin);
  if (!pin.screenshot_url) {
    return at && <span className="block text-hint text-gray-600">{placeLabel(at)}</span>;
  }
  return (
    <span className="relative mt-2 block w-fit max-w-sm">
      <img
        src={pin.screenshot_url}
        alt={`付箋${n}を貼った画面`}
        loading="lazy"
        className="w-full rounded border border-gray-300"
      />
      {at && (
        <span
          aria-hidden="true"
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
        >
          <PinNumber n={n} />
        </span>
      )}
    </span>
  );
}

/**
 * 付箋の写真と、貼った場所の印（S-09、作品ページの「みんなのレビュー」）。
 * 写真がない付箋は、画面のパスと場所の言葉だけの小さな枠にする
 */
export function PinShot({
  pin,
  n,
  className = "",
}: {
  pin: WriterPin;
  n: number;
  className?: string;
}) {
  const at = pinRatio(pin);
  if (!pin.screenshot_url) {
    return (
      <span
        className={`flex flex-col items-start justify-center gap-0.5 rounded-lg bg-gray-100 px-3 py-2.5 text-sm text-gray-600 ${className}`}
      >
        {pin.page_path !== "/" && (
          <code className="max-w-full truncate font-mono text-[13px]">{pin.page_path}</code>
        )}
        {at && <span className="text-hint">{placeLabel(at)}</span>}
      </span>
    );
  }
  return (
    <span
      className={`relative block overflow-hidden rounded-lg border border-gray-200 bg-white ${className}`}
    >
      <img
        src={pin.screenshot_url}
        alt={`付箋${n}を貼った画面`}
        loading="lazy"
        className="block w-full"
      />
      {at && (
        <span
          aria-hidden="true"
          className="absolute -translate-x-1/2 -translate-y-full"
          style={{ left: `${at.x * 100}%`, top: `${at.y * 100}%` }}
        >
          <PlaceMark size={28} />
        </span>
      )}
    </span>
  );
}
