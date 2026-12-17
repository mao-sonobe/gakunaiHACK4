import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button";
import { ExternalLoginButtons } from "../../components/ExternalLoginButtons";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useLogin } from "../../features/auth/useAuth";
import { externalErrorMessage } from "../../features/auth/useExternalLogin";
import { fieldErrors, formMessage } from "../../lib/errors";

/** S-03 ログイン */
export function LoginPage() {
  const login = useLogin();
  const navigate = useNavigate();
  const location = useLocation();
  const [params] = useSearchParams();
  // 画面の中で来たときは state、GoogleやGitHubから戻ってきたときは return_to。別のサイトへは送らない
  const returnTo = params.get("return_to");
  const from =
    (location.state as { from?: string } | null)?.from ??
    (returnTo && /^\/(?![/\\])/.test(returnTo) ? returnTo : "/");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const errors = fieldErrors(login.error);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await login.mutateAsync({ email, password });
      navigate(from, { replace: true });
    } catch {
      // エラーは login.error から画面に出す
    }
  };

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">ログイン</h1>
      <FormAlert message={externalErrorMessage(params.get("error"))} />
      <ExternalLoginButtons returnTo={from} />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <FormAlert message={formMessage(login.error)} />
        <TextField
          label="メールアドレス"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <TextField
          label="パスワード"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <Button type="submit" disabled={login.isPending}>
          {login.isPending ? "ログインしています" : "ログイン"}
        </Button>
        <Link to="/password/forgot" className="link self-start text-sm">
          パスワードを忘れたとき
        </Link>
      </form>
      <p>
        はじめての方は
        <Link to="/register" state={{ from }} className="link">
          登録
        </Link>
        してください。
      </p>
    </section>
  );
}
