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

/** 写真の上で、付箋を貼った場所を指す赤い押しピン。針の先が場所に来るよう、左右の真ん中・下を合わせて置く */
export function PushPin({ n, size = 34 }: { n?: number; size?: number }) {
  return (
    <span className="relative inline-block" style={{ width: size * 0.7, height: size }}>
      <svg viewBox="0 0 24 34" width={size * 0.7} height={size} aria-hidden="true">
        <path d="M12 18 L12 33" stroke="#8a8a8a" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="10" r="9.5" fill="#d7261e" />
        <circle cx="12" cy="10" r="9.5" fill="url(#pushpin-shine)" />
        <circle cx="8.5" cy="6.5" r="2.6" fill="#fff" opacity="0.55" />
        <defs>
          <radialGradient id="pushpin-shine" cx="0.35" cy="0.3" r="0.8">
            <stop offset="0" stopColor="#ff6b5f" />
            <stop offset="1" stopColor="#a5130d" stopOpacity="0.9" />
          </radialGradient>
        </defs>
      </svg>
      {n !== undefined && (
        <span
          className="absolute left-1/2 top-0 flex -translate-x-1/2 items-center justify-center text-[11px] font-black leading-none text-white"
          style={{ width: size * 0.56, height: size * 0.56, top: size * 0.02 }}
        >
          {n}
        </span>
      )}
    </span>
  );
}
