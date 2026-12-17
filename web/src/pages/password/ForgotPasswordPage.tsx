import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useForgotPassword } from "../../features/auth/usePasswordReset";
import { fieldErrors, formMessage } from "../../lib/errors";

/** S-05 パスワード再設定：メールを送る */
export function ForgotPasswordPage() {
  const forgot = useForgotPassword();
  const [email, setEmail] = useState("");
  const [localError, setLocalError] = useState<string | undefined>();
  const errors = fieldErrors(forgot.error);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (email.trim() === "") {
      setLocalError("メールアドレスを入力してください");
      return;
    }
    setLocalError(undefined);
    try {
      await forgot.mutateAsync(email.trim());
    } catch {
      // エラーは画面に出す
    }
  };

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">パスワードの再設定</h1>
      {forgot.isSuccess ? (
        <div role="status" className="flex flex-col gap-4">
          <p>
            {email}
            が登録されていれば、パスワードを決め直すためのメールを送りました。メールのリンクは1時間使えます。
          </p>
          <p className="text-sm text-gray-600">
            メールが届かないときは、迷惑メールのフォルダーと、入力したメールアドレスを確かめてください。GoogleやGitHubで登録した人は、パスワードではなくそちらでログインしてください。
          </p>
          <Link to="/login" className="link">
            ログインに戻る
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <p>
            登録したメールアドレスを入れてください。パスワードを決め直すためのリンクを送ります。
          </p>
          <FormAlert message={errors.email ? null : formMessage(forgot.error)} />
          <TextField
            label="メールアドレス"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={localError ?? errors.email}
          />
          <Button type="submit" disabled={forgot.isPending}>
            {forgot.isPending ? "送っています" : "メールを送る"}
          </Button>
          <Link to="/login" className="link self-start">
            ログインに戻る
          </Link>
        </form>
      )}
    </section>
  );
}
