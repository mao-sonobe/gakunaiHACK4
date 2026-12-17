import { useState, type FormEvent } from "react";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { StickyPaper } from "../../components/StickyPaper";

interface Props {
  /** 何枚目の付箋か */
  n: number;
  pagePath: string;
  onPagePath: (path: string) => void;
  busy: boolean;
  error: string | null;
  onSave: (comment: string) => Promise<void>;
  /** Escで閉じる */
  onCancel: () => void;
  className?: string;
}

/**
 * 付箋を1枚書く（docs/05_screens.md の S-19）。Figmaのコメントのように、黄色い紙にそのまま書き、
 * 右下のチェックで貼る。どの画面かは枠の中から読めないので、下の小さな欄で直せるようにする
 */
export function StickyComposer({
  n,
  pagePath,
  onPagePath,
  busy,
  error,
  onSave,
  onCancel,
  className = "",
}: Props) {
  const [comment, setComment] = useState("");
  const empty = comment.trim() === "";
  const save = async () => {
    if (empty || busy) return;
    try {
      await onSave(comment);
    } catch {
      // エラーは error から出す
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void save();
  };
  return (
    <StickyPaper className={`w-72 max-w-full ${className}`} sheetClassName="px-4 pb-3 pt-3.5">
      <form
        aria-label={`付箋${n}`}
        // 空のまま貼ろうとしたときに、ブラウザの吹き出しを出さない（チェックは押せないようにしてある）
        noValidate
        onSubmit={onSubmit}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCancel();
          // Ctrl（Mac は⌘）＋Enterでも貼れる
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void save();
        }}
        className="flex flex-col gap-2"
      >
        <textarea
          autoFocus
          required
          aria-label="気になったこと"
          placeholder="気になったこと"
          maxLength={500}
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="w-full resize-none border-0 bg-transparent p-0 font-medium leading-6 placeholder:text-[#8a7a3a] focus:outline-none focus:ring-0"
        />
        <FormAlert message={error} />
        <div className="flex items-center gap-2">
          <input
            type="text"
            inputMode="url"
            aria-label="画面"
            maxLength={500}
            value={pagePath}
            onChange={(e) => onPagePath(e.target.value)}
            className="paper-sub min-w-0 flex-1 rounded border-0 bg-white/40 px-2 py-1 font-mono text-[13px] focus:bg-white/70 focus:outline-none"
          />
          <button
            type="submit"
            aria-label="貼る"
            disabled={busy || empty}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-white transition-opacity disabled:opacity-30"
          >
            <Icon name="check" size={18} />
          </button>
        </div>
      </form>
    </StickyPaper>
  );
}
