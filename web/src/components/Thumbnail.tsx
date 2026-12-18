import type { ReactNode } from "react";
import { pastelFor, pick } from "../lib/pastel";

interface Props {
  slug: string;
  url: string | null | undefined;
  /** 画像に重ねる付箋の番号 */
  pins?: number;
  /** card：一覧、large：作品詳細、form：レビューの入力の横、pick：おまかせの半分の画面 */
  kind?: "card" | "large" | "form" | "pick";
  className?: string;
}

type Bar = [x: number, y: number, w: number, h: number, r: number, color: string];
const G = "#e3e1d9";
const BRAND = "#3758bc";

/** 一覧の絵。数はFigmaの「作品サムネイル」のpx（白い画面の左上から）。順番はlib/pastel.tsの色と同じ */
const cards: Bar[][] = [
  [
    [14, 14, 109, 8, 4, BRAND],
    [14, 31, 232, 6, 3, G],
    [14, 45, 163, 6, 3, G],
  ],
  [
    [14, 14, 85, 101, 4, G],
    [107, 14, 85, 101, 4, G],
    [200, 14, 85, 101, 4, G],
  ],
  [
    [14, 14, 109, 101, 4, G],
    [133, 14, 107, 8, 4, "#b84012"],
    [133, 31, 153, 6, 3, G],
  ],
  [
    [14, 14, 87, 23, 4, G],
    [107, 14, 87, 23, 4, BRAND],
    [200, 14, 87, 23, 4, G],
    [14, 45, 191, 6, 3, G],
  ],
  [
    [14, 14, 82, 8, 4, "#1c1b19"],
    [14, 31, 245, 6, 3, G],
    [14, 45, 245, 6, 3, G],
    [14, 60, 136, 6, 3, G],
  ],
  [
    [14, 14, 82, 31, 4, G],
    [102, 14, 82, 31, 4, G],
    [190, 14, 82, 31, 4, BRAND],
  ],
];
const large: Bar[] = [
  [29, 29, 205, 15, 7.5, BRAND],
  [29, 58, 186, 114, 9, "#f9e3cb"],
  [228, 58, 186, 114, 9, G],
  [427, 58, 186, 114, 9, G],
  [29, 186, 468, 8, 4, G],
  [29, 209, 351, 8, 4, G],
  [29, 232, 409, 8, 4, G],
];

/** 作品の画像。まだないときは、色を付けた絵を出す */
export function Thumbnail({ slug, url, pins = 0, kind = "card", className = "" }: Props) {
  if (url && kind === "pick") {
    // 画像があるときも、絵がないときと同じ場所と大きさに置く
    return (
      <div aria-hidden="true" className={`relative ${pastelFor(slug)} ${className}`}>
        <img
          src={url}
          alt=""
          loading="lazy"
          className="absolute inset-x-[27px] top-16 aspect-[335/159] rounded-lg object-cover sm:inset-x-2 sm:top-12 sm:aspect-auto sm:h-[75%] sm:rounded-[24px]"
        />
      </div>
    );
  }
  if (url) {
    return <img src={url} alt="" loading="lazy" className={`object-cover ${className}`} />;
  }
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden ${kind === "form" ? "bg-pastel-blue" : pastelFor(slug)} ${className}`}
    >
      {kind === "card" && (
        <Screen size={[368, 145]} at={[33, 23, 301, 9]}>
          {bars(cards[pick(slug, cards.length)] ?? [])}
        </Screen>
      )}
      {kind === "large" && (
        <Screen size={[765, 430]} at={[61, 35, 642, 13]}>
          {bars(large)}
        </Screen>
      )}
      {kind === "pick" && (
        // FigmaのA1「レビューする作品をおまかせで選んだ（案・ボタンを両端に）」の「作品の画面（大きく）」。
        // スマホは縦横の比を保った小さめの画面、PCは横いっぱいの画面
        <>
          <span className="absolute inset-x-[27px] top-16 block aspect-[335/159] sm:hidden">
            <Screen size={[335, 159]} at={[0, 0, 335, 8]}>
              {bars([
                [16, 16, 94, 110, 4, G],
                [120, 16, 94, 110, 4, G],
                [224, 16, 94, 110, 4, G],
              ])}
            </Screen>
          </span>
          <span className="absolute inset-x-2 top-12 hidden h-[75%] sm:block">
            <Screen size={[1309, 392]} at={[0, 0, 1309, 24]}>
              {bars([
                [61, 38, 370, 273, 12, G],
                [465, 38, 370, 273, 12, G],
                [869, 38, 370, 273, 12, G],
              ])}
            </Screen>
          </span>
        </>
      )}
      {kind === "form" && (
        <Screen size={[349, 207]} at={[41, 21, 267, 9]}>
          {bars([[17, 17, 93, 8, 4, BRAND]])}
          {[35, 72, 109].map((y) => (
            <rect
              key={y}
              x={17.5}
              y={y + 0.5}
              width={232}
              height={26}
              rx={4}
              fill="#fff"
              stroke={G}
            />
          ))}
        </Screen>
      )}
      {spots[kind].slice(0, pins).map(([x, y], i) => (
        <span
          key={x}
          className="absolute -translate-x-1/2 -translate-y-1/2"
          style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
        >
          <PinNumber n={kind === "card" ? pins : i + 1} />
        </span>
      ))}
    </div>
  );
}

/** 番号を重ねる場所（Figmaの位置） */
const spots: Record<NonNullable<Props["kind"]>, [number, number][]> = {
  card: [[241.5 / 368, 64.5 / 145]],
  large: [],
  pick: [],
  form: [
    [251.5 / 349, 70.5 / 207],
    [90.5 / 349, 138.5 / 207],
  ],
};

const bars = (list: Bar[]) =>
  list.map(([x, y, width, height, rx, fill]) => (
    <rect key={`${x}-${y}`} {...{ x, y, width, height, rx, fill }} />
  ));

function Screen({
  size: [w, h],
  at: [x, y, width, rx],
  children,
}: {
  size: [number, number];
  at: [x: number, y: number, width: number, radius: number];
  children: ReactNode;
}) {
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMin slice"
      className="absolute inset-0 h-full w-full"
    >
      <g transform={`translate(${x} ${y})`}>
        <rect width={width} height={h} rx={rx} fill="#fff" />
        {children}
      </g>
    </svg>
  );
}

/** 付箋の番号の丸 */
export function PinNumber({ n }: { n: number }) {
  return (
    <span className="inline-flex h-[29px] min-w-[29px] shrink-0 items-center justify-center rounded-full border-2 border-ink bg-note px-1 text-[13px] font-bold leading-none text-ink">
      {n}
    </span>
  );
}
