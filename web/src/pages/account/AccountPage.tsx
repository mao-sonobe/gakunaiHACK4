import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { User } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextField } from "../../components/TextField";
import { useAccount } from "../../features/account/useAccount";
import { useMe } from "../../features/auth/useAuth";
import { fieldErrors, formMessage } from "../../lib/errors";
import { AvatarCropper } from "./AvatarCropper";

const NAME_MAX = 50;
const PASSWORD_MIN = 10;

/** S-22 アカウント情報：プロフィール画像、名前、メールアドレス、パスワードを、欄ごとに保存する */
export function AccountPage() {
  const me = useMe();
  const user = me.data;
  if (!user) return <p>読み込んでいます</p>;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8">
      <Link to="/mypage" className="link self-start">
        マイページへ戻る
      </Link>
      <h1 className="text-2xl font-black">アカウント情報</h1>
      <AvatarSection user={user} />
      <NameSection user={user} />
      <EmailSection user={user} />
      <PasswordSection user={user} />
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="card flex flex-col gap-4 p-5 sm:p-6">
      <h2 id={id} className="text-lg font-black">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** パスワードのない人が、ログインから時間がたって確かめ直しが要るとき */
const needsReauth = (e: unknown) => e instanceof ApiError && e.status === 403;

function ReauthNotice() {
  return (
    <div role="alert" className="flex flex-col items-start gap-2">
      <p>確かめるため、もう一度ログインしてください。</p>
      <Link to="/login" state={{ from: "/account" }} className="btn btn-outline min-h-11 px-4">
        ログインする
      </Link>
    </div>
  );
}

function AvatarSection({ user }: { user: User }) {
  const { uploadAvatar, removeAvatar } = useAccount();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const onPick = (f: File | undefined) => {
    setDone(null);
    if (!f) return;
    if (!["image/jpeg", "image/png"].includes(f.type)) {
      setError("JPEGかPNGの画像を選んでください");
      return;
    }
    setError(null);
    setFile(f);
  };
  const onDecide = async (jpeg: Blob) => {
    try {
      await uploadAvatar.mutateAsync(jpeg);
      setFile(null);
      setDone("プロフィール画像を変えました");
    } catch (e) {
      setError(fieldErrors(e).image ?? formMessage(e));
    }
  };
  const onRemove = async () => {
    try {
      await removeAvatar.mutateAsync();
      setDone("プロフィール画像を外しました");
    } catch (e) {
      setError(formMessage(e));
    }
  };

  return (
    <Section id="account-avatar" title="プロフィール画像">
      {file ? (
        <AvatarCropper
          file={file}
          busy={uploadAvatar.isPending}
          onDecide={onDecide}
          onCancel={() => setFile(null)}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <Avatar name={user.display_name} src={user.avatar_url} size="xl" />
          <label className="btn btn-outline min-h-11 cursor-pointer px-4 focus-within:outline focus-within:outline-2">
            画像を選ぶ
            <input
              type="file"
              accept="image/jpeg,image/png"
              className="sr-only"
              onChange={(e) => {
                onPick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
          {user.avatar_url && (
            <button
              type="button"
              className="btn btn-outline min-h-11 px-4"
              onClick={onRemove}
              disabled={removeAvatar.isPending}
            >
              外す
            </button>
          )}
        </div>
      )}
      <FormAlert message={error} />
      {done && <p role="status">{done}</p>}
      <p className="text-hint text-gray-600">レビューやチームで、ほかの人にも見えます。</p>
    </Section>
  );
}

function NameSection({ user }: { user: User }) {
  const { updateName } = useAccount();
  const [name, setName] = useState(user.display_name);
  const [local, setLocal] = useState<string | undefined>();
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed === "" || [...trimmed].length > NAME_MAX) {
      setLocal(`名前は1〜${NAME_MAX}字で書いてください`);
      return;
    }
    setLocal(undefined);
    try {
      await updateName.mutateAsync(trimmed);
    } catch {
      // エラーは画面に出す
    }
  };
  return (
    <Section id="account-name" title="名前">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <TextField
          label="表示名"
          hint="レビューやチームに出る名前です"
          required
          maxLength={NAME_MAX}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            updateName.reset();
          }}
          error={local ?? fieldErrors(updateName.error).display_name}
        />
        <FormAlert
          message={
            fieldErrors(updateName.error).display_name ? null : formMessage(updateName.error)
          }
        />
        {updateName.isSuccess && <p role="status">名前を保存しました</p>}
        <Button type="submit" className="self-start" disabled={updateName.isPending}>
          保存
        </Button>
      </form>
    </Section>
  );
}

function EmailSection({ user }: { user: User }) {
  const { requestEmailChange } = useAccount();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const err = requestEmailChange.error;
  const fields = fieldErrors(err);
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await requestEmailChange.mutateAsync({
        email,
        current_password: user.password_set ? current : null,
      });
      setOpen(false);
      setCurrent("");
    } catch {
      // エラーは画面に出す
    }
  };
  const sent = requestEmailChange.data;
  return (
    <Section id="account-email" title="メールアドレス">
      <p className="break-all">{user.email}</p>
      {sent && !open && (
        <p role="status">
          {sent.email}
          に確認のメールを送りました。1時間以内にリンクを開くと変わります。それまでは今のアドレスのままです。
        </p>
      )}
      {open ? (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <TextField
            label="新しいメールアドレス"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fields.email}
          />
          {user.password_set && (
            <TextField
              label="今のパスワード"
              type="password"
              autoComplete="current-password"
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              error={fields.current_password}
            />
          )}
          {needsReauth(err) ? (
            <ReauthNotice />
          ) : (
            <FormAlert message={Object.keys(fields).length > 0 ? null : formMessage(err)} />
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={requestEmailChange.isPending}>
              確認のメールを送る
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              やめる
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => {
            requestEmailChange.reset();
            setOpen(true);
          }}
        >
          変える
        </Button>
      )}
    </Section>
  );
}

function PasswordSection({ user }: { user: User }) {
  const { changePassword } = useAccount();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [local, setLocal] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  // 決めたあとは、今のパスワードの欄を出す形に変わる
  const [hadPassword] = useState(user.password_set);
  const err = changePassword.error;
  const errors = { ...fieldErrors(err), ...local };
  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setDone(false);
    const errs: Record<string, string> = {};
    if (password.length < PASSWORD_MIN) errs.password = `${PASSWORD_MIN}文字以上にしてください`;
    if (confirm !== password) errs.confirm = "上のパスワードと同じものを入れてください";
    setLocal(errs);
    if (Object.keys(errs).length > 0) return;
    try {
      await changePassword.mutateAsync({
        current_password: hadPassword ? current : null,
        password,
      });
      setCurrent("");
      setPassword("");
      setConfirm("");
      setDone(true);
    } catch {
      // エラーは画面に出す
    }
  };
  return (
    <Section id="account-password" title={hadPassword ? "パスワード" : "パスワードを決める"}>
      {!hadPassword && (
        <p>
          GoogleかGitHubで登録したので、まだパスワードがありません。決めると、メールアドレスとパスワードでもログインできます。
        </p>
      )}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        {hadPassword && (
          <TextField
            label="今のパスワード"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            error={errors.current_password}
          />
        )}
        <TextField
          label="新しいパスワード"
          type="password"
          autoComplete="new-password"
          required
          hint={`${PASSWORD_MIN}文字以上`}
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
        {needsReauth(err) ? (
          <ReauthNotice />
        ) : (
          <FormAlert message={Object.keys(fieldErrors(err)).length > 0 ? null : formMessage(err)} />
        )}
        {done && (
          <p role="status">
            パスワードを{hadPassword ? "変えました" : "決めました"}
            。ほかの端末ではログアウトしました。AIとのつなぎも切れたので、つなぎ直してください。
          </p>
        )}
        <Button type="submit" className="self-start" disabled={changePassword.isPending}>
          {hadPassword ? "変える" : "決める"}
        </Button>
      </form>
    </Section>
  );
}
