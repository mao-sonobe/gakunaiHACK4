import { Link, useSearchParams } from "react-router-dom";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useMe } from "../../features/auth/useAuth";
import { useConfirmCampus } from "../../features/me/useAffiliation";
import { formMessage } from "../../lib/errors";

/**
 * S-12c 学内のメールの確認。開いただけでは確かめず、ボタンを押したら確かめる（メールのリンクを自動で開く仕組みに先に使われないように）。
 * 大学のメールを、ログインしていないブラウザで開くことが多いので、ログインしていなくても確かめられる
 */
export function VerifyCampusPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const confirm = useConfirmCampus();
  const { data: me } = useMe();

  if (confirm.isSuccess) {
    return (
      <section className="card mx-auto flex w-full max-w-md flex-col items-center gap-5 p-6 text-center sm:p-8">
        <Avatar
          name={me?.display_name ?? confirm.data.display_name}
          affiliation="campus"
          size="lg"
        />
        <h1 role="status" className="text-2xl font-black">
          学内として確認しました
        </h1>
        <p>アイコンが青で縁取られ、学内の人だと分かるようになりました。</p>
        {me ? (
          <Link to="/mypage" className="btn-brand w-full">
            マイページへ戻る
          </Link>
        ) : (
          <Link to="/login" state={{ from: "/mypage" }} className="btn-brand w-full">
            ログインする
          </Link>
        )}
      </section>
    );
  }
  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-5 p-6 sm:p-8">
      <h1 className="text-2xl font-black">学内のメールの確認</h1>
      <p>
        {me
          ? `${me.display_name}さんのアカウントを、学内のアカウントとして確かめます。`
          : "確認のメールを送ったアカウントを、学内のアカウントとして確かめます。ログインしていなくても確かめられます。"}
      </p>
      <FormAlert
        message={
          confirm.error
            ? (formMessage(confirm.error) ??
              "このリンクは使えません。マイページからもう一度送ってください")
            : null
        }
      />
      <Button onClick={() => confirm.mutate(token)} disabled={confirm.isPending || token === ""}>
        学内として確認する
      </Button>
    </section>
  );
}
