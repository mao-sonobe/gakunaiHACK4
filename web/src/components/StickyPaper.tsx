import type { ReactNode } from "react";

interface Props {
  /** 黄はまだ直していない声、緑は直した声（docs/05_screens.md の付箋の見た目） */
  color?: "yellow" | "green";
  className?: string;
  sheetClassName?: string;
  children: ReactNode;
}

/** Figmaの「付箋の紙」と同じ、縁が少しゆがんだ紙の付箋 */
export function StickyPaper({
  color = "yellow",
  className = "",
  sheetClassName = "",
  children,
}: Props) {
  return (
    <div className={`paper ${color === "green" ? "paper-green" : ""} ${className}`}>
      <div className={`paper-sheet ${sheetClassName}`}>{children}</div>
    </div>
  );
}

/**
 * 付箋を貼った場所の印（Figmaの「付箋の場所（モヤモヤ）」150:2087）。
 * 吹き出しの先が場所に来るよう、左右の真ん中・下を合わせて置く。番号は右上に小さく出す
 */
export function PlaceMark({ n, size = 40 }: { n?: number; size?: number }) {
  return (
    <span
      className="relative inline-block drop-shadow-[0_2px_2px_rgb(0_0_0/0.22)]"
      style={{ width: size * 0.85, height: size }}
    >
      <svg viewBox="5 2 42 52" width={size * 0.85} height={size} aria-hidden="true">
        <path
          d="M21 39.8C16.7 38.6 13 35.9 10.5 32.1 8.1 28.4 7.1 23.9 7.7 19.5 8.3 15 10.5 11 13.8 8.1 17.2 5.1 21.5 3.5 26 3.5s8.8 1.6 12.2 4.6c3.4 2.9 5.6 7 6.2 11.4.6 4.4-.4 8.9-2.9 12.7-2.4 3.7-6.2 6.5-10.5 7.7L26 52.5z"
          fill="#fff"
          stroke="#3A3835"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M30.1 21.8c-.5.4-1.7 1.9-3 2.2-1.3.3-3.4.1-4.9-.4-1.5-.4-2.7-1.4-4-2.2-1.3-.9-3.4-1.8-3.9-2.9-.5-1 .3-2.4.9-3.4.6-1 1.4-2 2.6-2.6 1.2-.5 3.1-.7 4.7-.6 1.6.1 3.5.6 4.9 1.3 1.4.7 2.6 1.9 3.3 2.9.7 1.1 1 2.2 1 3.3 0 1.1-.5 2.3-.8 3.4-.2 1.1.2 2.5-.6 3.2-.8.7-2.9.9-4.3.8-1.4-.1-3.1-.6-4-1.6-.8-.9-1-2.6-1-3.9 0-1.3.6-2.7 1.2-3.8.6-1.2 1.5-2.3 2.6-3.2 1.1-.9 2.7-2 4-2.2 1.4-.2 3 .4 4.2 1 1.1.7 2.1 1.8 2.6 2.9.5 1.2.6 2.8.2 4-.4 1.3-1.4 2.6-2.4 3.6-1 1-2.2 4.1-3.6 2.4M26.5 30.3c.7.1 1.9-.9 2-1.2 0-.3-1.2-1.1-1.7-.8-.6.3-1.7 2.1-1.6 2.8.1.7 1.5 1.5 2 1.6.5.1 1.3-.8 1.2-1-.1-.2-1.4-.7-1.8-.2-.4.5-.3 2.5-.4 3"
          fill="none"
          stroke="#3A3835"
          strokeWidth="1.05"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {n !== undefined && (
        <span className="absolute -right-1.5 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-ink px-1 text-[11px] font-bold leading-none text-white">
          {n}
        </span>
      )}
    </span>
  );
}
