import { useState, type FormEvent } from "react";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { StickyPaper } from "../../components/StickyPaper";

interface Props {
  /** 何枚目の付箋か */
  n: number;
  busy: boolean;
  error: string | null;
  onSave: (comment: string) => Promise<void>;
  /** Escで閉じる */
  onCancel: () => void;
  className?: string;
  /** 紙の上に小さく出す、どこへの付箋か（「作品全体への付箋」など） */
  label?: string;
  /** 書いた付箋をつまんだとき。渡したときだけ、つまめる */
  onDragOut?: (
    comment: string,
    e: { clientX: number; clientY: number; view: Window | null },
  ) => void;
}

/**
 * 付箋を1枚書く（docs/05_screens.md の S-19）。Figmaのコメントのように、黄色い紙にそのまま書き、
 * 右下のチェックで貼る。左下の×（またはEsc）で取り消す。どの画面かは書いてもらわず、写真と場所で伝える
 */
export function StickyComposer({
  n,
  busy,
  error,
  onSave,
  onCancel,
  onDragOut,
  className = "",
  label,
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
        onPointerDown={(e) => {
          // 付箋のどこを押してもつまめる（ボタンの上は除く）。少し動かしたときだけ引っぱる扱いにする
          if (!onDragOut || empty || busy) return;
          if ((e.target as HTMLElement).closest("button")) return;
          onDragOut(comment, {
            clientX: e.clientX,
            clientY: e.clientY,
            view: e.currentTarget.ownerDocument.defaultView,
          });
        }}
        // 書いた文字をブラウザが持ち運ぶ動き（文字のドラッグ）を止める。止めないと、付箋を落とせない
        onDragStart={onDragOut ? (e) => e.preventDefault() : undefined}
        style={onDragOut && !empty ? { touchAction: "none" } : undefined}
        className={`flex flex-col gap-2 ${onDragOut && !empty ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        {label && <p className="paper-sub text-hint">{label}</p>}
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
        <div className="flex items-center justify-between gap-2">
          {/* 場所を選び直したいとき、書くのをやめたいときに戻る（Escでも同じ） */}
          <button
            type="button"
            onClick={onCancel}
            aria-label="取り消す"
            title="取り消す"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink/70 hover:bg-black/5"
          >
            <Icon name="close" size={18} />
          </button>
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
