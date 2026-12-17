import { useState, type FormEvent } from "react";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { StickyPaper } from "../../components/StickyPaper";

interface Props {
  /** 何枚目の付箋か */
  n: number;
  pagePath: string;
  onPagePath: (path: string) => void;
  /** 場所を決めずに書くとき（画面を映していない、枠に出せない）は true */
  noPlace?: boolean;
  busy: boolean;
  error: string | null;
  onSave: (comment: string) => Promise<void>;
  onCancel: () => void;
  className?: string;
}

/**
 * 付箋を1枚書く欄。小窓、枠の画面のどちらでも同じ見た目にする（docs/05_screens.md の S-19）。
 * 枠の中の画面は読めないので、どの画面かはレビュアーに書いてもらう
 */
export function StickyComposer({
  n,
  pagePath,
  onPagePath,
  noPlace = false,
  busy,
  error,
  onSave,
  onCancel,
  className = "",
}: Props) {
  const [comment, setComment] = useState("");
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await onSave(comment);
    } catch {
      // エラーは error から出す
    }
  };
  return (
    <StickyPaper className={className} sheetClassName="p-4">
      <form
        onSubmit={(e) => void onSubmit(e)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        className="flex flex-col gap-3"
      >
        <p className="text-sm font-bold">
          付箋{n}
          {noPlace && <span className="paper-sub ml-2 font-normal">場所なし</span>}
        </p>
        <label className="flex flex-col gap-1 font-bold">
          気になったこと
          <textarea
            autoFocus
            required
            maxLength={500}
            rows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            className="field font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-bold">
          画面
          <span className="paper-sub font-normal">
            作品のURLの、ドメインのあとの部分（例：/recipes）。トップなら / のまま
          </span>
          <input
            type="text"
            inputMode="url"
            maxLength={500}
            value={pagePath}
            onChange={(e) => onPagePath(e.target.value)}
            className="field font-normal"
          />
        </label>
        <FormAlert message={error} />
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={busy || comment.trim() === ""}
            className="btn btn-ink flex-1 text-sm"
          >
            {busy ? "貼っています" : "貼る"}
          </button>
          <Button type="button" variant="secondary" onClick={onCancel} className="text-sm">
            やめる
          </Button>
        </div>
      </form>
    </StickyPaper>
  );
}
