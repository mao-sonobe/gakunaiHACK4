import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useMe } from "../../features/auth/useAuth";
import { InviteForm } from "../../features/me/InviteForm";
import {
  useCancelInvite,
  useLeaveTeam,
  usePendingInvites,
  useRemoveMember,
  useTeam,
} from "../../features/me/useTeam";
import { formMessage } from "../../lib/errors";

/** 期限を「12月25日まで」のように日本時間で出す */
function untilDate(iso: string): string {
  const jst = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${jst.getUTCMonth() + 1}月${jst.getUTCDate()}日まで`;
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
  const cancel = useCancelInvite(slug);
  const remove = useRemoveMember(slug);
  const leave = useLeaveTeam(slug);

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

      {isOwner && left !== null && max !== null && <InviteForm slug={slug} left={left} max={max} />}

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
