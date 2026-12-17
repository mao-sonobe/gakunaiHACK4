import { pastelFor } from "../lib/pastel";

/** 名前の1文字目の丸。名前は隣に書くので、読み上げない。重ねて並べるときはringで白い縁を付ける */
export function Avatar({ name, ring = false }: { name: string; ring?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-ink ${
        ring ? "h-[37px] w-[37px] border-2 border-white" : "h-[33px] w-[33px]"
      } ${pastelFor(name)}`}
    >
      {[...name][0] ?? "?"}
    </span>
  );
}
