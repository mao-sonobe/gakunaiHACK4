import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { FieldNote } from "../../components/FieldNote";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { fieldErrors, formMessage } from "../../lib/errors";
import { useInvite } from "./useTeam";

const RATE_LIMITED = "今日はこれ以上招待できません。明日また送ってください";

/** 招待のエラーを、何をすればよいかが分かる文にする（docs/05_screens.md の S-12「チーム」） */
function inviteError(error: unknown): string {
  if (error instanceof ApiError && error.code === "rate_limited") return RATE_LIMITED;
  return fieldErrors(error).email ?? formMessage(error) ?? "招待を送れませんでした";
}

/** 期限までの日数（招待した直後の案内に使う） */
function daysUntil(iso: string): number {
  return Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

interface Row {
  key: number;
  email: string;
  error?: string;
}

/**
 * チームに招待するメールアドレスの欄。S-12 の「チーム」、S-06b、作品ページのチームで使う。
 * 「＋ もう1人」で欄を増やし、まとめて送る（1人ずつ順に送り、送れなかった人だけ欄に残す）。
 * left は「あと何人招待できるか」。0 なら入力欄を出さずに上限を伝える
 */
export function InviteForm({
  slug,
  left,
  max,
  onSent,
}: {
  slug: string;
  left: number;
  max: number;
  onSent?: (email: string) => void;
}) {
  const invite = useInvite(slug);
  const next = useRef(1);
  const [rows, setRows] = useState<Row[]>([{ key: 0, email: "" }]);
  const [sent, setSent] = useState<string | null>(null);
  const [stopped, setStopped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const inputs = useRef(new Map<number, HTMLInputElement>());

  if (left === 0) return <p className="note">チームは{max}人までです</p>;

  const filled = rows.filter((r) => r.email.trim() !== "");
  const canAdd = rows.length < left;

  const setRow = (key: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const add = () => {
    const key = next.current++;
    setRows((rs) => [...rs, { key, email: "" }]);
    // 足した欄にすぐ書けるようにする
    requestAnimationFrame(() => inputs.current.get(key)?.focus());
  };

  const remove = (key: number) => setRows((rs) => rs.filter((r) => r.key !== key));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSent(null);
    setStopped(null);
    setBusy(true);
    const done: { email: string; expires_at: string }[] = [];
    const remain: Row[] = [];
    let limited = false;
    for (const r of rows) {
      const email = r.email.trim();
      if (email === "") continue;
      if (limited) {
        remain.push({ ...r, error: undefined });
        continue;
      }
      try {
        const out = await invite.mutateAsync(email);
        done.push(out);
        onSent?.(out.email);
      } catch (err) {
        // 1日の上限に届いたら、残りは送らずに欄に残す
        if (err instanceof ApiError && err.code === "rate_limited") {
          limited = true;
          remain.push({ ...r, error: undefined });
          continue;
        }
        remain.push({ ...r, error: inviteError(err) });
      }
    }
    setBusy(false);
    if (limited) setStopped(RATE_LIMITED);
    if (done.length > 0) {
      setSent(
        done.length === 1
          ? `${done[0].email}に招待を送りました。${daysUntil(done[0].expires_at)}日間使えます`
          : `${done.length}人に招待を送りました。${daysUntil(done[0].expires_at)}日間使えます`,
      );
    }
    setRows(remain.length > 0 ? remain : [{ key: next.current++, email: "" }]);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <FormAlert message={stopped} />
      {sent && (
        <p role="status" className="note">
          {sent}
        </p>
      )}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 font-bold">
          招待する人のメールアドレス<FieldNote required>必須</FieldNote>
        </legend>
        {rows.map((r, i) => (
          <div key={r.key} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <input
                ref={(el) => {
                  if (el) inputs.current.set(r.key, el);
                  else inputs.current.delete(r.key);
                }}
                type="email"
                autoComplete="off"
                className="field flex-1"
                aria-label={
                  rows.length === 1 ? "招待する人のメールアドレス" : `${i + 1}人目のメールアドレス`
                }
                aria-invalid={r.error ? true : undefined}
                aria-describedby={r.error ? `${id}-${r.key}-error` : `${id}-hint`}
                value={r.email}
                onChange={(e) => setRow(r.key, { email: e.target.value, error: undefined })}
              />
              {rows.length > 1 && (
                <button
                  type="button"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100"
                  aria-label={`${i + 1}人目の欄を消す`}
                  disabled={busy}
                  onClick={() => remove(r.key)}
                >
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
            {r.error && (
              <p id={`${id}-${r.key}-error`} className="text-sm text-danger">
                {r.error}
              </p>
            )}
          </div>
        ))}
        <p id={`${id}-hint`} className="text-hint text-gray-600">
          あと{left}人招待できます
        </p>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        {canAdd && (
          <button
            type="button"
            className="btn btn-outline min-h-11 gap-1"
            disabled={busy}
            onClick={add}
          >
            <Icon name="plus" size={16} />
            もう1人
          </button>
        )}
        <Button type="submit" className="min-h-11" disabled={busy || filled.length === 0}>
          {filled.length > 1 ? `${filled.length}人に招待を送る` : "招待する"}
        </Button>
      </div>
    </form>
  );
}
