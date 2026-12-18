import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { ExternalLoginButtons } from "../../components/ExternalLoginButtons";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useRegister } from "../../features/auth/useAuth";
import { fieldErrors, formMessage } from "../../lib/errors";
import { afterSignupPath } from "../welcome-ai/WelcomeAiPage";

/** S-04 登録 */
export function RegisterPage() {
  const register = useRegister();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const errors = fieldErrors(register.error);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await register.mutateAsync({ email, password, display_name: displayName });
      navigate(afterSignupPath(from), { replace: true });
    } catch {
      // エラーは register.error から画面に出す
    }
  };

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">登録</h1>
      <p>
        大学のメールアドレスで登録すると、すぐに使えます。卒業生の方は、ほかのアドレスで登録すると運営が確認します。
      </p>
      <ExternalLoginButtons returnTo={from} action="登録" />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <FormAlert message={formMessage(register.error)} />
        <TextField
          label="表示名"
          autoComplete="nickname"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={errors.display_name}
          hint="レビューや作品に表示される名前です"
        />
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
          autoComplete="new-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <Button type="submit" disabled={register.isPending}>
          {register.isPending ? "登録しています" : "登録する"}
        </Button>
      </form>
      <p>
        登録済みの方は
        <Link to="/login" state={{ from }} className="link">
          ログイン
        </Link>
        してください。
      </p>
    </section>
  );
}
