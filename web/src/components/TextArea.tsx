import { useId, type TextareaHTMLAttributes } from "react";

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
  /** 「どちらか1つ必須」のように、必須の印の代わりに出す言葉 */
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
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
        {note && <span className="ml-1 text-sm text-danger">{note}</span>}
      </label>
      <textarea
        id={id}
        rows={4}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        className={`rounded border px-3 py-2 focus:outline-none focus:ring-2 focus:ring-brand ${
          error ? "border-danger" : "border-gray-400"
        }`}
        {...input}
      />
      {hint && (
        <p id={hintId} className="text-sm text-gray-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
