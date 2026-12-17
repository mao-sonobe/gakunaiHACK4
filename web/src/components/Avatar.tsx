import { pastelFor } from "../lib/pastel";

/** 名前の1文字目の丸。名前は隣に書くので、読み上げない */
export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-white text-sm font-bold text-ink ${pastelFor(name)}`}
    >
      {[...name][0] ?? "?"}
    </span>
  );
}
