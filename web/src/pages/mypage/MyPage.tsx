import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { ProfileInput, User } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextArea } from "../../components/TextArea";
import { TextField } from "../../components/TextField";
import { useMe } from "../../features/auth/useAuth";
import { useMyProjects, useMyReviews, useSaveProfile } from "../../features/me/useMe";
import { authorStatusLabels } from "../../features/reviews/ReviewCard";
import { fieldErrors, formMessage } from "../../lib/errors";
import { relativeTime } from "../../lib/time";

/** S-12 マイページ */
export function MyPage() {
  const { data: user } = useMe();
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-bold">マイページ</h1>
      <MyProjects />
      <MyReviews />
      {user && <Profile key={user.id} user={user} />}
    </div>
  );
}

function MyProjects() {
  const { data, isPending, error } = useMyProjects();
  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-projects">
      <h2 id="my-projects" className="text-xl font-bold">
        自分の作品
      </h2>
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error ? (
        <p className="text-danger">作品を読み込めませんでした。</p>
      ) : data.length === 0 ? (
        <p>
          まだ作品がありません。
          <Link to="/projects/new" className="text-brand underline">
            作品を登録する
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((p) => (
            <li
              key={p.slug}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-gray-300 bg-white p-3"
            >
              <Link to={`/projects/${p.slug}/dashboard`} className="font-bold text-brand underline">
                {p.title}
              </Link>
              <span className="text-sm">届いたレビュー{p.review_count}件</span>
              {p.unread_review_count > 0 && (
                <span className="text-sm font-bold">未読{p.unread_review_count}件</span>
              )}
              {p.locked_review_count > 0 && (
                <span className="text-sm text-gray-600">
                  まだ読めないもの{p.locked_review_count}件
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MyReviews() {
  const { data, isPending, error } = useMyReviews();
  const fixed = (data ?? []).filter((r) => r.author_status === "done").length;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-reviews">
      <h2 id="my-reviews" className="text-xl font-bold">
        自分が書いたレビュー
      </h2>
      {fixed > 0 && (
        <p className="rounded bg-brand-light p-3">あなたのレビューで直った作品：{fixed}件</p>
      )}
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error ? (
        <p className="text-danger">レビューを読み込めませんでした。</p>
      ) : data.length === 0 ? (
        <p>
          まだレビューを書いていません。
          <Link to="/?sort=needs_review" className="text-brand underline">
            レビューを待っている作品を見る
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-gray-300 bg-white p-3"
            >
              <Link to={`/reviews/${r.id}/edit`} className="font-bold text-brand underline">
                {r.project.title}
              </Link>
              <span className="text-sm text-gray-600">
                {r.status === "draft"
                  ? "下書き"
                  : r.submitted_at
                    ? relativeTime(r.submitted_at)
                    : ""}
              </span>
              {r.status === "submitted" && (
                <span className="text-sm">作者の対応：{authorStatusLabels[r.author_status]}</span>
              )}
              {r.helpful && <span className="text-sm">👍 役に立った</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Profile({ user }: { user: User }) {
  const save = useSaveProfile();
  const [values, setValues] = useState<ProfileInput>({
    display_name: user.display_name,
    grade: user.grade,
    bio: user.bio ?? "",
  });
  const errors = fieldErrors(save.error);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ ...values, display_name: values.display_name.trim() });
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="profile">
      <h2 id="profile" className="text-xl font-bold">
        プロフィール
      </h2>
      <form onSubmit={onSubmit} noValidate className="flex max-w-md flex-col gap-4">
        <FormAlert message={formMessage(save.error)} />
        <TextField
          label="表示名"
          required
          value={values.display_name}
          error={errors.display_name}
          onChange={(e) => setValues({ ...values, display_name: e.target.value })}
        />
        <TextField
          label="学年"
          hint="任意。数字で入力します"
          type="number"
          min={1}
          inputMode="numeric"
          value={values.grade ?? ""}
          error={errors.grade}
          onChange={(e) =>
            setValues({ ...values, grade: e.target.value === "" ? null : Number(e.target.value) })
          }
        />
        <TextArea
          label="自己紹介"
          hint="任意"
          value={values.bio}
          error={errors.bio}
          onChange={(e) => setValues({ ...values, bio: e.target.value })}
        />
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>
            保存する
          </Button>
          <span aria-live="polite" className="text-sm text-gray-600">
            {save.isSuccess ? "保存しました" : ""}
          </span>
        </div>
      </form>
    </section>
  );
}
