import type { Affiliation } from "../api/types";
import { pastelFor } from "../lib/pastel";

const badgeLabels: Partial<Record<Affiliation, string>> = {
  campus: "学内で確認済み",
  alumni: "OB・OG",
};

/**
 * 名前の1文字目の丸（プロフィール画像があれば画像）。名前は隣に書くので、読み上げない。重ねて並べるときはringで白い縁を付ける。
 * 縁取り（docs/05_screens.mdの3章）：学内は青、OB・OGは虹色。popularならその外側を青く光らせる
 */
export function Avatar({
  name,
  src = null,
  ring = false,
  size = "md",
  affiliation,
  popular = false,
}: {
  name: string;
  /** プロフィール画像（S-22）。なければ頭文字を出す */
  src?: string | null;
  ring?: boolean;
  /** sm：作品カードの作った人（22px）、lg：検索の候補（40px）、xl：アカウント情報（80px） */
  size?: "sm" | "md" | "lg" | "xl";
  affiliation?: Affiliation;
  popular?: boolean;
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
  const face = src ? (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      className={`inline-block shrink-0 rounded-full bg-gray-100 object-cover ${box}`}
    />
  ) : (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-ink ${box} ${pastelFor(name)}`}
    >
      {[...name][0] ?? "?"}
    </span>
  );
  const badge = affiliation ? badgeLabels[affiliation] : undefined;
  if (!badge && !popular) {
    return face;
  }
  const label = [badge, popular ? "レビューをたくさんもらっています" : undefined]
    .filter(Boolean)
    .join("、");
  const frame =
    affiliation === "alumni" ? "avatar-alumni" : affiliation === "campus" ? "avatar-campus" : "";
  // h-fit：横に並べたとき、隣の高さに合わせて縁だけ縦に伸びないようにする
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`avatar-frame inline-flex h-fit shrink-0 rounded-full ${frame} ${popular ? "avatar-popular" : ""}`}
    >
      {face}
    </span>
  );
}
