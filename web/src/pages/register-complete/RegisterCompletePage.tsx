import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import {
  providerLabels,
  useCompleteSignup,
  usePendingSignup,
  type PendingSignup,
} from "../../features/auth/useExternalLogin";
import { fieldErrors, formMessage } from "../../lib/errors";
import { afterSignupPath } from "../welcome-ai/WelcomeAiPage";

/** S-04b 登録の確認。GoogleやGitHubで初めて入った人に、表示名を決めてもらう */
export function RegisterCompletePage() {
  const { data, isPending } = usePendingSignup();
  if (isPending) return <p>読み込んでいます</p>;
  if (!data) {
    return (
      <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
        <h1 className="text-2xl font-black">登録の確認</h1>
        <p>登録の途中の情報がありません。時間がたつと消えます。</p>
        <p>
          <Link to="/login" className="link">
            ログインからやり直す
          </Link>
        </p>
      </section>
    );
  }
  return <Form pending={data} />;
}

function Form({ pending }: { pending: PendingSignup }) {
  const complete = useCompleteSignup();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(pending.display_name);
  const errors = fieldErrors(complete.error);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const { return_to } = await complete.mutateAsync(displayName);
      navigate(afterSignupPath(return_to), { replace: true });
    } catch {
      // エラーは complete.error から画面に出す
    }
  };

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">あと1つだけ確認します</h1>
      <p>
        {providerLabels[pending.provider]}の{pending.email}で登録します。
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <FormAlert message={formMessage(complete.error)} />
        <TextField
          label="表示名"
          autoComplete="nickname"
          required
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={errors.display_name}
          hint="レビューや作品に表示される名前です。本名でなくてもかまいません"
        />
        <Button type="submit" disabled={complete.isPending}>
          {complete.isPending ? "登録しています" : "この名前で始める"}
        </Button>
      </form>
    </section>
  );
}
