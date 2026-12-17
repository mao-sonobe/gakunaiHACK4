import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useResetPassword } from "../../features/auth/usePasswordReset";
import { fieldErrors, formMessage } from "../../lib/errors";

const MIN_LENGTH = 10;

/** S-05 パスワード再設定：メールのリンクから来て、新しいパスワードを決める */
export function ResetPasswordPage() {
  const [params] = useSearchParams();
  // トークンは最初に読んで画面の状態に持ち、URLからは消す（履歴や画面の共有に残さない）
  const [token] = useState(() => params.get("token") ?? "");
  useEffect(() => {
    if (params.has("token")) window.history.replaceState(null, "", window.location.pathname);
  }, [params]);

  const reset = useResetPassword();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [local, setLocal] = useState<Record<string, string>>({});
  const errors = { ...fieldErrors(reset.error), ...local };
  // トークンの期限切れや使用済みは、メールを送り直してもらう
  const expired =
    reset.error instanceof ApiError &&
    (reset.error.status === 410 ||
      (reset.error.status === 422 && "token" in fieldErrors(reset.error)));

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (password.length < MIN_LENGTH) errs.password = `${MIN_LENGTH}文字以上にしてください`;
    if (confirm !== password) errs.confirm = "上のパスワードと同じものを入れてください";
    setLocal(errs);
    if (Object.keys(errs).length > 0) return;
    try {
      await reset.mutateAsync({ token, password });
    } catch {
      // エラーは画面に出す
    }
  };

  if (token === "") {
    return (
      <Card>
        <p>
          リンクが正しくありません。メールのリンクをもう一度開くか、メールを送り直してください。
        </p>
        <Link to="/password/forgot" className="link self-start">
          メールを送り直す
        </Link>
      </Card>
    );
  }

  if (reset.isSuccess) {
    return (
      <Card>
        <p role="status">パスワードを決め直しました。新しいパスワードでログインしてください。</p>
        <Link to="/login" className="btn btn-brand">
          ログインする
        </Link>
      </Card>
    );
  }

  return (
    <Card>
      {expired ? (
        <div role="alert" className="flex flex-col gap-2">
          <p>このリンクは使えなくなっています。期限が切れたか、もう使われています。</p>
          <Link to="/password/forgot" className="link self-start">
            メールを送り直す
          </Link>
        </div>
      ) : (
        <FormAlert message={errors.password || errors.token ? null : formMessage(reset.error)} />
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          label="新しいパスワード"
          type="password"
          autoComplete="new-password"
          required
          hint={`${MIN_LENGTH}文字以上。よく使われるパスワードは使えません`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <TextField
          label="新しいパスワード（確認）"
          type="password"
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
        />
        <Button type="submit" disabled={reset.isPending}>
          {reset.isPending ? "決め直しています" : "パスワードを決め直す"}
        </Button>
      </form>
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">新しいパスワード</h1>
      {children}
    </section>
  );
}
