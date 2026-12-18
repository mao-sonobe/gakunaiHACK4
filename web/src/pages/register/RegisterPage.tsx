import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { ExternalLoginButtons } from "../../components/ExternalLoginButtons";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useRegister } from "../../features/auth/useAuth";
import { fieldErrors, formMessage } from "../../lib/errors";
import { afterSignupPath } from "../welcome-ai/WelcomeAiPage";
import { StatusChoice, type SignupStatus } from "./StatusChoice";

/** S-04 登録 */
export function RegisterPage() {
  const register = useRegister();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<SignupStatus>("student");
  const [alumniName, setAlumniName] = useState("");
  const [year, setYear] = useState("");
  const errors = fieldErrors(register.error);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await register.mutateAsync(
        status === "student"
          ? { email, password, display_name: displayName, status }
          : {
              email,
              password,
              display_name: displayName,
              status,
              alumni_name: alumniName,
              graduation_year: Number(year),
            },
      );
      const signupNotice =
        status === "student"
          ? `${email.trim().toLowerCase()}に確認のメールを送りました。リンクを開くと学内として認証されます`
          : "申請しました。運営が確かめたら通知します";
      navigate(afterSignupPath(from), { replace: true, state: { signupNotice } });
    } catch {
      // エラーは register.error から画面に出す
    }
  };

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">登録</h1>
      <p>在学中の人は大学のメールアドレスで、卒業した人はどのアドレスでも登録できます。</p>
      <ExternalLoginButtons returnTo={from} action="登録" />
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <FormAlert message={formMessage(register.error)} />
        <StatusChoice value={status} onChange={setStatus} />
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
          label={status === "student" ? "大学のメールアドレス" : "メールアドレス"}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          hint={
            status === "student"
              ? "届いた確認のメールのリンクを開くと、学内として認証されます"
              : undefined
          }
        />
        {status === "alumni" && (
          <>
            <TextField
              label="在学中の名前"
              autoComplete="name"
              required
              value={alumniName}
              onChange={(e) => setAlumniName(e.target.value)}
              error={errors.alumni_name}
              hint="運営が卒業生か確かめるときにだけ使います。ほかの人には見せません"
            />
            <TextField
              label="卒業年度"
              type="number"
              inputMode="numeric"
              required
              placeholder="2024"
              value={year}
              onChange={(e) => setYear(e.target.value)}
              error={errors.graduation_year}
            />
          </>
        )}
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
        <p className="text-sm text-ink-soft">
          {status === "alumni" ? "登録すると、OB・OGの申請も一緒に送ります。" : ""}
          あとからマイページの所属でも認証できます。
        </p>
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
