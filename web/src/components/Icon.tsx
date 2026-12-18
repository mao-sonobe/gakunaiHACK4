/**
 * 線のアイコン（FigmaのC案とLucide、ISCライセンス）。アイコンは読み上げない。
 * 文字のないボタンでは、ボタンにaria-labelを付けて意味を伝える
 */
const paths = {
  bell: "M10 21a2 2 0 0 0 4 0M18 8A6 6 0 0 0 6 8c0 7-3 7-3 9h18c0-2-3-2-3-9",
  lock: "M8 10V7a4 4 0 0 1 8 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2",
  unlock: "M7 11V7a5 5 0 0 1 9.9-1M5 11h14v10H5z",
  pin: "M12 17v5M16 3H8a2 2 0 0 0 0 4l1 5-3 3v2h12v-2l-3-3 1-5a2 2 0 0 0 0-4",
  check: "m5 12 4 4L19 6",
  chevronDown: "m6 9 6 6 6-6",
  chevronLeft: "m15 5-7 7 7 7",
  close: "m6 6 12 12M18 6 6 18",
  external: "M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
  note: "M3 3h18v12l-6 6H3zM15 21v-6h6",
  wrench:
    "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z",
  thumbsUp:
    "M7 10v12M15 5.9 14 10h5.8a2 2 0 0 1 2 2.5l-2.4 8A2 2 0 0 1 17.500 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.800a2 2 0 0 0 1.800-1.100L12 2a3.100 3.100 0 0 1 3 3.900z",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8M22 21v-2a4 4 0 0 0-3-3.900M16 3.100a4 4 0 0 1 0 7.800",
  clock: "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20M12 6v6l4 2",
  plus: "M12 5v14M5 12h14",
  // 送る操作はすべてこの紙飛行機にする（Figmaの「紙飛行機」）
  send: "M21.5 3.2 12 12.4M21.5 3.2l-6.4 17-3.1-7.8-7.6-3.6z",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  camera:
    "M14.5 4h-5L8 6H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3zM12 10a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7",
  cursor: "M5 3l6 17 2.5-7.5L21 10z",
  monitor: "M3 4h18v12H3zM8 20h8M12 16v4",
  pen: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  search: "M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14M20 20l-4-4",
  shuffle: "M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5",
  phone: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1M11 18h2",
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d={paths[name]} />
    </svg>
  );
}
