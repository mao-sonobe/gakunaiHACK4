import { pastelFor } from "../lib/pastel";

/** 名前の1文字目の丸。名前は隣に書くので、読み上げない。重ねて並べるときはringで白い縁を付ける */
export function Avatar({
  name,
  ring = false,
  size = "md",
}: {
  name: string;
  ring?: boolean;
  /** sm：作品カードの作った人（22px）、lg：検索の候補（40px） */
  size?: "sm" | "md" | "lg";
}) {
  const box =
    size === "sm"
      ? "h-[22px] w-[22px] text-[11px]"
      : size === "lg"
        ? "h-10 w-10 text-[15px]"
        : ring
          ? "h-[37px] w-[37px] border-2 border-white text-[13px]"
          : "h-[33px] w-[33px] text-[13px]";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink ${box} ${pastelFor(name)}`}
    >
      {[...name][0] ?? "?"}
    </span>
  );
}
