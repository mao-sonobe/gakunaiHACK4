import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useLogout, useMe } from "../../features/auth/useAuth";
import { useAcceptInvite, useInvitePreview } from "../../features/me/useTeam";
import { formMessage } from "../../lib/errors";

/**
 * S-20 チームへの招待。招待のメールのURLから来る（docs/05_screens.md の S-20）。
 * GET /invites/{token} の結果で出し分ける。招待先のメールアドレスは出さない
 */
export function InvitePage() {
  const { token = "" } = useParams();
  const me = useMe();
  const preview = useInvitePreview(token);
  const path = `/invites/${token}`;

  if (preview.isPending || me.isPending) {
    return (
      <Frame>
        <p>読み込んでいます</p>
      </Frame>
    );
  }
  if (preview.error) {
    const notFound = preview.error instanceof ApiError && preview.error.status === 404;
    return (
      <Frame>
        <p role="alert">
          {notFound
            ? "この招待は見つかりませんでした。メールのURLをもう一度確かめてください"
            : "招待を読み込めませんでした。時間をおいて開き直してください"}
        </p>
      </Frame>
    );
  }
  const inv = preview.data;

  if (inv.status === "expired") {
    return (
      <Frame>
        <p>この招待は期限が切れています。招待した人に、もう一度送ってもらってください。</p>
      </Frame>
    );
  }
  if (inv.status === "accepted") {
    return (
      <Frame>
        <p>この招待はもう使われています。</p>
        {me.data && (
          <Link to="/mypage" className="btn btn-outline min-h-11 self-start">
            マイページへ
          </Link>
        )}
      </Frame>
    );
  }

  const lead = (
    <p className="text-lg">
      {`${inv.invited_by ? `${inv.invited_by.display_name}さんから、` : ""}作品「${inv.project?.title ?? ""}」のチームに招待されています。`}
    </p>
  );

  if (!me.data) {
    return (
      <Frame>
        {lead}
        <p>ログインしてから招待を受けてください。</p>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link to="/login" state={{ from: path }} className="btn btn-brand min-h-11">
            ログイン
          </Link>
          <Link to="/register" state={{ from: path }} className="btn btn-outline min-h-11">
            登録する
          </Link>
        </div>
      </Frame>
    );
  }

  if (inv.matches_you === false) {
    return (
      <Frame>
        {lead}
        <WrongAccount path={path} />
      </Frame>
    );
  }

  return (
    <Frame>
      {lead}
      <Accept token={token} />
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <section
      aria-labelledby="invite-heading"
      className="card mx-auto flex w-full max-w-lg flex-col gap-5 p-6 sm:p-8"
    >
      <h1 id="invite-heading" className="text-2xl font-black">
        チームへの招待
      </h1>
      {children}
    </section>
  );
}

function Accept({ token }: { token: string }) {
  const accept = useAcceptInvite(token);
  const navigate = useNavigate();
  return (
    <>
      <FormAlert message={formMessage(accept.error)} />
      <p className="text-hint text-gray-600">
        チームに入ると、届いたレビューを解放のルールどおりに読めるようになり、作品の編集もできます。
      </p>
      <Button
        type="button"
        className="min-h-11 self-start"
        disabled={accept.isPending}
        onClick={async () => {
          try {
            const { slug } = await accept.mutateAsync();
            navigate(`/projects/${slug}/dashboard`);
          } catch {
            // エラーは accept.error から画面に出す
          }
        }}
      >
        チームに入る
      </Button>
    </>
  );
}

function WrongAccount({ path }: { path: string }) {
  const logout = useLogout();
  const navigate = useNavigate();
  return (
    <>
      <p role="alert">招待されたメールアドレスのアカウントでログインしてください。</p>
      <Button
        type="button"
        variant="secondary"
        className="min-h-11 self-start"
        disabled={logout.isPending}
        onClick={async () => {
          await logout.mutateAsync();
          navigate("/login", { state: { from: path } });
        }}
      >
        ログアウトして、ログインし直す
      </Button>
    </>
  );
}
