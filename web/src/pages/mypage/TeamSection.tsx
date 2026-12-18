import { useState, type FormEvent } from "react";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useMe } from "../../features/auth/useAuth";
import {
  useCancelInvite,
  useInvite,
  useLeaveTeam,
  usePendingInvites,
  useRemoveMember,
  useTeam,
} from "../../features/me/useTeam";
import { ApiError } from "../../api/client";
import { fieldErrors, formMessage } from "../../lib/errors";

/** 期限を「12月25日まで」のように日本時間で出す */
function untilDate(iso: string): string {
  const jst = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日まで`;
}

/** 招待のエラーを、何をすればよいかが分かる文にする（docs/05_screens.md の S-12「チーム」） */
function inviteError(error: unknown): string | null {
  if (error instanceof ApiError && error.code === "rate_limited") {
    return "今日はこれ以上招待できません。明日また送ってください";
  }
  return formMessage(error);
}

/**
 * S-12 マイページの「チーム」。作品ごとに開く。
 * owner は招待、招待の取り消し、メンバーを外すことができ、member は自分で抜けられる
 */
export function TeamSection({ slug, onLeft }: { slug: string; onLeft: () => void }) {
  const me = useMe().data;
  const team = useTeam(slug);
  const isOwner = team.data?.my_role === "owner";
  const pending = usePendingInvites(slug, isOwner);
  const invite = useInvite(slug);
  const cancel = useCancelInvite(slug);
  const remove = useRemoveMember(slug);
  const leave = useLeaveTeam(slug);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);

  if (team.isPending) return <p>読み込んでいます</p>;
  if (team.error || !team.data) {
    return (
      <p className="text-danger">チームを読み込めませんでした。時間をおいて開き直してください。</p>
    );
  }
  const { members, title } = team.data;
  const invites = pending.data?.invites ?? [];
  const max = pending.data?.maxMembers ?? null;
  const left = max === null ? null : Math.max(0, max - members.length - invites.length);

  const onInvite = async (e: FormEvent) => {
    e.preventDefault();
    setSent(null);
    try {
      const out = await invite.mutateAsync(email.trim());
      setSent(`${out.email}に招待を送りました。${daysUntil(out.expires_at)}日間使えます`);
      setEmail("");
    } catch {
      // エラーは invite.error から画面に出す
    }
  };

  const actionError = formMessage(cancel.error ?? remove.error ?? leave.error);

  return (
    <div className="flex flex-col gap-6">
      <FormAlert message={actionError} />

      <div className="flex flex-col gap-2">
        <h4 className="font-bold">メンバー</h4>
        <ul className="flex flex-col divide-y divide-gray-100">
          {members.map((m) => (
            <li key={m.id} className="flex min-h-11 flex-wrap items-center gap-3 py-2">
              <span className="font-bold">{m.display_name}</span>
              {m.role === "owner" && <span className="pill">owner</span>}
              {isOwner && m.id !== me?.id && (
                <Button
                  type="button"
                  variant="secondary"
                  className="ml-auto min-h-11 px-4 text-sm"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`${m.display_name}さんをチームから外しますか？`)) {
                      remove.mutate(m.id);
                    }
                  }}
                >
                  外す
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>

      {isOwner && (
        <div className="flex flex-col gap-2">
          <h4 className="font-bold">招待中</h4>
          {pending.isPending ? (
            <p>読み込んでいます</p>
          ) : pending.error ? (
            <p className="text-danger">招待中の一覧を読み込めませんでした。</p>
          ) : invites.length === 0 ? (
            <p className="text-hint text-gray-600">招待中の人はいません</p>
          ) : (
            <ul className="flex flex-col divide-y divide-gray-100">
              {invites.map((i) => (
                <li
                  key={i.id}
                  className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-2"
                >
                  <span className="break-all">{i.email}</span>
                  <span className="text-hint text-gray-600">{untilDate(i.expires_at)}</span>
                  <Button
                    type="button"
                    variant="secondary"
                    className="ml-auto min-h-11 px-4 text-sm"
                    disabled={cancel.isPending}
                    onClick={() => {
                      if (window.confirm(`${i.email}への招待を取り消しますか？`))
                        cancel.mutate(i.id);
                    }}
                  >
                    取り消す
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {isOwner &&
        left !== null &&
        (left === 0 ? (
          <p className="note">チームは{max}人までです</p>
        ) : (
          <form onSubmit={onInvite} className="flex flex-col gap-3" noValidate>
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
        ))}

      {!isOwner && (
        <div>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            disabled={leave.isPending}
            onClick={async () => {
              if (!window.confirm(`「${title}」のチームから抜けますか？`)) return;
              try {
                await leave.mutateAsync();
                onLeft();
              } catch {
                // エラーは上にまとめて出す
              }
            }}
          >
            チームから抜ける
          </Button>
        </div>
      )}

      <p className="text-hint text-gray-600">
        外したり抜けたりしても、それまでに読めていたレビューは読めたままです。
      </p>
    </div>
  );
}

/** 期限までの日数（招待した直後の案内に使う） */
function daysUntil(iso: string): number {
  return Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000));
}
