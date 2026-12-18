import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { fieldErrors, formMessage } from "../../lib/errors";
import { useInvite } from "./useTeam";

/** 招待のエラーを、何をすればよいかが分かる文にする（docs/05_screens.md の S-12「チーム」） */
function inviteError(error: unknown): string | null {
  if (error instanceof ApiError && error.code === "rate_limited") {
    return "今日はこれ以上招待できません。明日また送ってください";
  }
  return formMessage(error);
}

/** 期限までの日数（招待した直後の案内に使う） */
function daysUntil(iso: string): number {
  return Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

/**
 * チームに招待するメールアドレスの欄。S-12 の「チーム」と S-06b で使う。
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
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  if (left === 0) return <p className="note">チームは{max}人までです</p>;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSent(null);
    try {
      const out = await invite.mutateAsync(email.trim());
      setSent(`${out.email}に招待を送りました。${daysUntil(out.expires_at)}日間使えます`);
      setEmail("");
      onSent?.(out.email);
    } catch {
      // エラーは invite.error から画面に出す
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
      <FormAlert message={inviteError(invite.error)} />
      {sent && (
        <p role="status" className="note">
          {sent}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1">
          <TextField
            label="招待する人のメールアドレス"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            hint={`あと${left}人招待できます`}
            error={fieldErrors(invite.error).email}
            required
          />
        </div>
        <Button
          type="submit"
          className="min-h-11"
          disabled={invite.isPending || email.trim() === ""}
        >
          招待する
        </Button>
      </div>
    </form>
  );
}
