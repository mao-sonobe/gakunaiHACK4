import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useConfirmEmailChange } from "../../features/account/useAccount";
import { formMessage } from "../../lib/errors";

/**
 * S-22 メールアドレスの変更の確認：メールのリンクから来る。
 * 開いただけでは変えず、ボタンを押したら変える（メールの中のリンクを自動で開く仕組みに先に使われないように）
 */
export function EmailChangeConfirmPage() {
  const [params] = useSearchParams();
  // トークンは最初に読んで画面の状態に持ち、URLからは消す（履歴や画面の共有に残さない）
  const [token] = useState(() => params.get("token") ?? "");
  useEffect(() => {
    if (params.has("token")) window.history.replaceState(null, "", window.location.pathname);
  }, [params]);
  const confirm = useConfirmEmailChange();
  const expired =
    confirm.error instanceof ApiError &&
    (confirm.error.status === 400 || confirm.error.status === 404);

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">メールアドレスの変更</h1>
      {confirm.isSuccess ? (
        <>
          <p role="status">
            メールアドレスを{confirm.data.email}
            に変えました。次からは新しいアドレスでログインしてください。
          </p>
          <Link to="/account" className="btn btn-outline min-h-11 self-start px-4">
            アカウント情報へ
          </Link>
        </>
      ) : token === "" || expired ? (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p>このリンクは使えなくなっています。もう一度メールアドレスを変えてください。</p>
          <Link to="/account" className="link">
            アカウント情報へ
          </Link>
        </div>
      ) : (
        <>
          <p>下のボタンを押すと、メールアドレスが変わります。</p>
          <FormAlert message={formMessage(confirm.error)} />
          <Button
            type="button"
            className="self-start"
            disabled={confirm.isPending}
            onClick={() => confirm.mutate(token)}
          >
            メールアドレスを変える
          </Button>
        </>
      )}
    </section>
  );
}
