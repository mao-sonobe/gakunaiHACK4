import { useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { InviteForm } from "../../features/me/InviteForm";
import { usePendingInvites, useTeam } from "../../features/me/useTeam";

/**
 * S-06b チームの仲間を招待（作品の登録のすぐあと、docs/05_screens.md）。
 * 招待の仕組みはマイページの「チーム」と同じ。次へもあとで招待するも、作品のページ（S-02）へ進む。
 * 作品のページの「チームに招待する」からも開く（?from=project）。そのときは見出しと戻るボタンを変える
 */
export function TeamInvitePage() {
  const { slug = "" } = useParams();
  const fromProject = useSearchParams()[0].get("from") === "project";
  const team = useTeam(slug);
  const isOwner = team.data?.my_role === "owner";
  const pending = usePendingInvites(slug, isOwner);
  // この画面で送った人。取り消しはマイページの「チーム」で行う
  const [sent, setSent] = useState<string[]>([]);
  const next = `/projects/${slug}`;

  if (team.isPending) return <Frame fromProject={fromProject}>読み込んでいます</Frame>;
  if (team.error || !team.data) {
    return (
      <Frame fromProject={fromProject}>
        <p className="text-danger">作品を読み込めませんでした。時間をおいて開き直してください。</p>
      </Frame>
    );
  }
  if (!isOwner) {
    return (
      <Frame fromProject={fromProject}>
        <p>チームに招待できるのは、作品を登録した人（owner）だけです。</p>
        <Link to={`/projects/${slug}`} className="link self-start">
          作品ページへ
        </Link>
      </Frame>
    );
  }

  const invites = pending.data?.invites ?? [];
  const max = pending.data?.maxMembers ?? null;
  const left = max === null ? null : Math.max(0, max - team.data.members.length - invites.length);

  return (
    <Frame fromProject={fromProject}>
      <p>招待した人がメールのURLから入ると、届いたレビューを一緒に読めます。</p>

      {pending.error ? (
        <p className="text-danger">
          招待できる人数を読み込めませんでした。時間をおいて開き直してください。
        </p>
      ) : left === null || max === null ? (
        <p>読み込んでいます</p>
      ) : (
        <InviteForm
          slug={slug}
          left={left}
          max={max}
          onSent={(e) => setSent((s) => (s.includes(e) ? s : [...s, e]))}
        />
      )}

      {sent.length > 0 && (
        <div className="flex flex-col gap-2">
          <h2 className="font-bold">招待を送った人</h2>
          <ul className="flex flex-col divide-y divide-gray-100">
            {sent.map((e) => (
              <li key={e} className="break-all py-2">
                {e}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-gray-100 pt-5">
        {fromProject ? (
          <Link to={next} className="btn btn-outline min-h-11 self-start">
            作品のページへ戻る
          </Link>
        ) : sent.length > 0 ? (
          <Link to={next} className="btn btn-brand min-h-11 self-start">
            次へ
          </Link>
        ) : (
          <>
            <Link to={next} className="btn btn-outline min-h-11 self-start">
              あとで招待する
            </Link>
            <p className="text-hint text-gray-600">
              あとからでも、マイページの自分の作品の「チーム」から招待できます。
            </p>
          </>
        )}
      </div>
    </Frame>
  );
}

function Frame({ children, fromProject }: { children: ReactNode; fromProject: boolean }) {
  return (
    <section
      aria-labelledby="team-invite-heading"
      className="card mx-auto flex w-full max-w-xl flex-col gap-5 p-6 sm:p-8"
    >
      <h1 id="team-invite-heading" className="text-2xl font-black">
        {fromProject ? "チームに招待する" : "チームの仲間を招待しますか"}
      </h1>
      {children}
    </section>
  );
}
