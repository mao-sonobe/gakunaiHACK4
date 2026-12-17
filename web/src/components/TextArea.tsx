import { useId, type TextareaHTMLAttributes } from "react";
import { FieldNote } from "./FieldNote";

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
  /** 「任意」のように、必須の印の代わりに出す言葉 */
  requiredNote?: string;
}

/** ラベル、説明、エラーを結びつけた複数行の入力欄 */
export function TextArea({ label, error, hint, requiredNote, ...input }: Props) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  const note = input.required ? "必須" : requiredNote;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-bold">
        {label}
        {note && <FieldNote required={input.required}>{note}</FieldNote>}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-gray-600">
          {hint}
        </p>
      )}
      <textarea
        id={id}
        rows={4}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className="field"
        {...input}
      />
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
