import { pastelFor } from "../lib/pastel";

/** 名前の1文字目の丸（プロフィール画像があれば画像）。名前は隣に書くので、読み上げない。重ねて並べるときはringで白い縁を付ける */
export function Avatar({
  name,
  src = null,
  ring = false,
  size = "md",
}: {
  name: string;
  /** プロフィール画像（S-22）。なければ頭文字を出す */
  src?: string | null;
  ring?: boolean;
  /** sm：作品カードの作った人（22px）、lg：検索の候補（40px）、xl：アカウント情報（80px） */
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const box =
    size === "sm"
      ? "h-[22px] w-[22px] text-[11px]"
      : size === "lg"
        ? "h-10 w-10 text-[15px]"
        : size === "xl"
          ? "h-20 w-20 text-[28px]"
          : ring
            ? "h-[37px] w-[37px] border-2 border-white text-[13px]"
            : "h-[33px] w-[33px] text-[13px]";
  if (src) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className={`inline-block shrink-0 rounded-full bg-gray-100 object-cover ${box}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink ${box} ${pastelFor(name)}`}
    >
      {[...name][0] ?? "?"}
    </span>
  );
}
