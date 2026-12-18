import { useState, type FormEvent } from "react";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { ProviderIcon } from "../../components/ExternalLoginButtons";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useMe } from "../../features/auth/useAuth";
import { externalLoginUrl, useExternalProviders } from "../../features/auth/useExternalLogin";
import {
  useApplyAlumni,
  useMyAlumniApplication,
  useSendCampusVerification,
} from "../../features/me/useAffiliation";
import { fieldErrors, formMessage } from "../../lib/errors";

/** S-12 所属。承認待ちの人には、学内の確認のメールとOB・OGの申請を出す */
export function AffiliationSection() {
  const { data: me } = useMe();
  const pending = me?.affiliation === "pending";
  const app = useMyAlumniApplication(pending);
  if (!me) {
    return null;
  }
  return (
    <section className="flex flex-col gap-4" aria-labelledby="my-affiliation">
      <h2 id="my-affiliation" className="text-xl font-black">
        所属
      </h2>
      <div className="flex items-center gap-3">
        <Avatar
          name={me.display_name}
          affiliation={me.affiliation}
          popular={me.popular}
          size="lg"
        />
        <p className="font-bold">
          {me.affiliation === "campus"
            ? "学内で確認済みです"
            : me.affiliation === "alumni"
              ? "OB・OGとして承認されています"
              : "まだ認証されていません"}
        </p>
      </div>
      {pending && (
        <>
          <p className="rounded-2xl bg-note-pale p-4">
            認証されると、アイコンに縁取りが付き、学内の人やOB・OGだと分かるようになります。
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <CampusForm defaultEmail={me.email} />
            {app.data?.status === "pending" ? (
              <div className="card flex flex-col gap-2 p-5">
                <h3 className="font-black">卒業した人</h3>
                <p role="status" className="rounded-xl bg-note-light p-3">
                  申請しました。運営が確かめたら通知します
                </p>
                <p className="text-sm">
                  名前：{app.data.name}、卒業年度：{app.data.graduation_year}年
                </p>
              </div>
            ) : (
              <AlumniForm
                rejectedReason={app.data?.status === "rejected" ? app.data.reject_reason : null}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}

function CampusForm({ defaultEmail }: { defaultEmail: string }) {
  const send = useSendCampusVerification();
  // 大学のGoogleアカウントをつなぐと、メールを待たずにその場で学内になる（サーバーにGoogleの設定があるときだけ）
  const google = useExternalProviders().data?.google === true;
  const [email, setEmail] = useState(defaultEmail);
  const errors = fieldErrors(send.error);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    send.mutate(email);
  };
  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-3 p-5" noValidate>
      <h3 className="font-black">在学中の人</h3>
      <p className="text-sm">
        {google
          ? "大学のGoogleアカウントでログインするか、大学のメールアドレスに届くリンクを開くと、学内として認証され、アイコンが青で縁取られます。"
          : "大学のメールアドレスに確認のメールを送ります。リンクを開くと、学内として認証され、アイコンが青で縁取られます。"}
      </p>
      {google && (
        <>
          <a href={externalLoginUrl("google", "/mypage")} className="btn btn-outline">
            <ProviderIcon provider="google" />
            大学のGoogleアカウントで認証する
          </a>
          <p className="flex items-center gap-3 text-hint text-gray-600 before:h-px before:flex-1 before:bg-gray-200 after:h-px after:flex-1 after:bg-gray-200">
            またはメールで
          </p>
        </>
      )}
      {send.data ? (
        <p role="status" className="rounded-xl bg-pastel-green p-3">
          ✓ {send.data.email}に確認のメールを送りました。1時間以内にリンクを開いてください。
        </p>
      ) : (
        <FormAlert message={errors.email ? null : formMessage(send.error)} />
      )}
      <TextField
        label="大学のメールアドレス"
        type="email"
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={errors.email}
      />
      <Button type="submit" disabled={send.isPending}>
        {send.data ? "もう一度送る" : "確認のメールを送る"}
      </Button>
    </form>
  );
}

function AlumniForm({ rejectedReason }: { rejectedReason: string | null }) {
  const apply = useApplyAlumni();
  const [name, setName] = useState("");
  const [year, setYear] = useState("");
  const errors = fieldErrors(apply.error);
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    apply.mutate({ alumni_name: name, graduation_year: Number(year) });
  };
  return (
    <form onSubmit={onSubmit} className="card flex flex-col gap-3 p-5" noValidate>
      <h3 className="font-black">卒業した人</h3>
      <p className="text-sm">
        名前と卒業年度を送ると、運営が確かめます。承認されると、アイコンが虹色で縁取られます。
      </p>
      {rejectedReason && (
        <p role="alert" className="rounded-xl bg-danger-light p-3">
          前の申請は通りませんでした（{rejectedReason}）。もう一度申請できます。
        </p>
      )}
      <FormAlert
        message={errors.alumni_name || errors.graduation_year ? null : formMessage(apply.error)}
      />
      <TextField
        label="在学中の名前"
        autoComplete="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={errors.alumni_name}
      />
      <TextField
        label="卒業年度"
        type="number"
        inputMode="numeric"
        placeholder="2024"
        value={year}
        onChange={(e) => setYear(e.target.value)}
        error={errors.graduation_year}
      />
      <Button type="submit" variant="secondary" disabled={apply.isPending}>
        OB・OGとして申請する
      </Button>
    </form>
  );
}
