import { useId, type TextareaHTMLAttributes } from "react";
import { FieldNote } from "./FieldNote";

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
  /** 説明を、欄の上ではなく中に薄く出す。書き始めると消えるので、読み上げには残す */
  hintInside?: boolean;
  /** 「任意」のように、必須の印の代わりに出す言葉 */
  requiredNote?: string;
  /** 「55字（20字以上）」の最低の文字数。渡したときだけ、文字数を出す */
  countMin?: number;
}

/** ラベル、説明、エラーを結びつけた複数行の入力欄 */
export function TextArea({
  label,
  error,
  hint,
  hintInside = false,
  requiredNote,
  countMin,
  className = "",
  ...input
}: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  const note = input.required ? "必須" : requiredNote;
  return (
    <div className="flex flex-col">
      <label htmlFor={id} className="flex items-center font-bold leading-[25px]">
        {label}
        {note && <FieldNote required={input.required}>{note}</FieldNote>}
      </label>
      {hint && (
        <p
          id={hintId}
          className={hintInside ? "sr-only" : "mt-[9px] text-hint leading-5 text-gray-600"}
        >
          {hint}
        </p>
      )}
      <textarea
        id={id}
        rows={4}
        placeholder={hintInside ? hint : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`field py-[13px] ${hint && !hintInside ? "mt-2.5" : "mt-3"} ${className}`}
        {...input}
      />
      {countMin !== undefined && (
        <p className="mt-2 pr-1 text-right text-xs font-normal text-gray-600">
          {[...String(input.value ?? "").trim()].length}字（{countMin}字以上）
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1.5 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
