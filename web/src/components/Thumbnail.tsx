import { pastelFor, pick } from "../lib/pastel";

interface Props {
  slug: string;
  url: string | null | undefined;
  /** 画像に重ねる付箋の番号 */
  pins?: number;
  className?: string;
}

const bar = "h-[4%] min-h-1 rounded-full";
const block = "rounded bg-gray-200";

/** 画像がない作品に出す、画面の形の絵。作品ごとに形と色が決まる */
const layouts = [
  <>
    <div className={`${bar} w-2/5 bg-brand`} />
    <div className={`${bar} w-4/5 bg-gray-200`} />
    <div className={`${bar} w-3/5 bg-gray-200`} />
  </>,
  <div className="grid flex-1 grid-cols-3 gap-[3%]">
    <div className={block} />
    <div className={block} />
    <div className={block} />
  </div>,
  <div className="grid flex-1 grid-cols-[2fr_3fr] gap-[4%]">
    <div className={block} />
    <div className="flex flex-col gap-[8%]">
      <div className={`${bar} w-3/4 bg-accent`} />
      <div className={`${bar} w-full bg-gray-200`} />
    </div>
  </div>,
  <>
    <div className="grid h-1/4 grid-cols-3 gap-[3%]">
      <div className={block} />
      <div className="rounded bg-brand" />
      <div className={block} />
    </div>
    <div className={`${bar} w-3/4 bg-gray-200`} />
    <div className={`${bar} w-1/2 bg-gray-200`} />
  </>,
  <>
    <div className={`${bar} w-1/3 bg-ink`} />
    <div className={`${bar} w-11/12 bg-gray-200`} />
    <div className={`${bar} w-11/12 bg-gray-200`} />
    <div className={`${bar} w-1/2 bg-gray-200`} />
  </>,
];

/** 作品の画像。まだないときは、色を付けた絵を出す */
export function Thumbnail({ slug, url, pins = 0, className = "" }: Props) {
  if (url) {
    return <img src={url} alt="" loading="lazy" className={`object-cover ${className}`} />;
  }
  return (
    <div
      aria-hidden="true"
      className={`relative overflow-hidden px-[9%] pt-[6%] ${pastelFor(slug)} ${className}`}
    >
      <div className="flex h-full flex-col gap-[7%] rounded-t bg-white p-[4%]">
        {layouts[pick(`${slug}!`, layouts.length)]}
      </div>
      {pins > 0 && (
        <span className="absolute left-[62%] top-[34%]">
          <PinNumber n={pins} />
        </span>
      )}
    </div>
  );
}

/** 付箋の番号の丸 */
export function PinNumber({ n }: { n: number }) {
  return (
    <span className="inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-note px-1 text-xs font-bold text-ink">
      {n}
    </span>
  );
}
