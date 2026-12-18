import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { UnlockedReview, UpdateLogInput } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextArea } from "../../components/TextArea";
import { TextField } from "../../components/TextField";
import { useCreateUpdateLog, useUpdateLogDrafts } from "../../features/improve/useImprove";
import { useProjectReviews } from "../../features/reviews/useReviews";
import { fieldErrors, formMessage } from "../../lib/errors";

/** 送る前に分かる間違いだけを見る */
export function checkUpdateLogInput(v: UpdateLogInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (v.title.trim() === "") e.title = "タイトルを入力してください";
  if (v.body.trim() === "") e.body = "本文を入力してください";
  if (v.change_url.trim() !== "" && !v.change_url.trim().startsWith("https://"))
    e.change_url = "https://で始まるURLを入力してください";
  return e;
}

/** S-10 更新ログの作成 */
export function UpdateLogFormPage() {
  const { slug = "" } = useParams();
  const reviews = useProjectReviews(slug);
  const create = useCreateUpdateLog(slug);
  const [values, setValues] = useState<UpdateLogInput>({
    title: "",
    body: "",
    change_url: "",
    review_ids: [],
  });
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  // 付箋の中の「確かめて公開する」から来たときは、AIが書いた下書きを入れておく（docs/05_screens.mdのS-08）
  const [params] = useSearchParams();
  const draftId = params.get("draft");
  const drafts = useUpdateLogDrafts(slug);
  const draft = drafts.data?.find((d) => d.id === draftId) ?? null;
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    if (draft && !filled) {
      setValues({
        title: draft.title,
        body: draft.body,
        change_url: draft.change_url ?? "",
        review_ids: draft.review_ids,
        pin_ids: draft.pin_ids ?? [],
      });
      setFilled(true);
    }
  }, [draft, filled]);

  // 読めるレビューのうち、まだ「対応した」になっていないもの
  const candidates = (reviews.data?.reviews ?? []).filter(
    (r): r is UnlockedReview => !r.locked && r.author_status !== "done",
  );

  const toggle = (id: string, on: boolean) =>
    setValues((v) => ({
      ...v,
      review_ids: on ? [...v.review_ids, id] : v.review_ids.filter((x) => x !== id),
    }));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    const errs = checkUpdateLogInput(values);
    setLocalErrors(errs);
    if (Object.keys(errs).length > 0) return;
    create.mutate({
      ...values,
      title: values.title.trim(),
      body: values.body.trim(),
      change_url: values.change_url.trim(),
      ...(draft ? { draft_id: draft.id } : {}),
    });
  };

  const back = (
    <Link to={`/projects/${slug}/dashboard`} className="link">
      ダッシュボードに戻る
    </Link>
  );

  if (create.isSuccess) {
    const n = create.data.notified;
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-2xl font-black">更新ログを投稿しました</h1>
        <p role="status">
          {n > 0
            ? `${n}人のレビュアーに通知しました。`
            : "対応したレビューを選んでいないので、通知は送っていません。"}
        </p>
        {back}
      </div>
    );
  }

  const errors = { ...fieldErrors(create.error), ...localErrors };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-black">更新ログを書く</h1>
        {draft && (
          <p className="note text-sm">
            {draft.client_name ?? "AI"}
            が書いた下書きを入れました。確かめて直してから公開してください。公開すると、もとにしたレビューを書いた人に知らせます。
            {(draft.pin_ids?.length ?? 0) > 0 &&
              `もとにした付箋${draft.pin_ids?.length}枚は「直した」になり、緑の付箋に移ります。`}
          </p>
        )}
        {back}
      </header>
      <form
        onSubmit={onSubmit}
        noValidate
        className="card flex max-w-3xl flex-col gap-7 p-5 sm:p-8"
      >
        <FormAlert message={formMessage(create.error)} />
        <TextField
          label="タイトル"
          hint="何を直したかを一言で。例：登録のあとに完了のメッセージを出すようにした"
          required
          value={values.title}
          error={errors.title}
          onChange={(e) => setValues({ ...values, title: e.target.value })}
        />
        <TextArea
          label="本文"
          hint="直した理由や、試してほしいところ。Markdownで書けます"
          required
          value={values.body}
          error={errors.body}
          onChange={(e) => setValues({ ...values, body: e.target.value })}
        />
        <TextField
          label="変更のURL"
          hint="コミットやプルリクエストのURL"
          type="url"
          value={values.change_url}
          error={errors.change_url}
          onChange={(e) => setValues({ ...values, change_url: e.target.value })}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="font-bold">対応したレビュー</legend>
          <p className="text-hint text-gray-600">
            選んだレビューは「対応した」になり、書いた人に通知が届きます。
          </p>
          {reviews.isPending ? (
            <p>読み込んでいます</p>
          ) : candidates.length === 0 ? (
            <p className="text-sm">選べるレビューはありません。</p>
          ) : (
            candidates.map((r) => (
              <label key={r.id} className="flex items-start gap-3 rounded p-2 hover:bg-gray-50">
                <input
                  type="checkbox"
                  className="mt-1 h-5 w-5 shrink-0 accent-ink"
                  checked={values.review_ids.includes(r.id)}
                  onChange={(e) => toggle(r.id, e.target.checked)}
                />
                <span>
                  {r.one_fix}
                  <span className="ml-2 text-hint text-gray-600">{r.reviewer.display_name}</span>
                </span>
              </label>
            ))
          )}
          {errors.review_ids && <p className="text-sm text-danger">{errors.review_ids}</p>}
        </fieldset>
        <Button type="submit" disabled={create.isPending} className="self-start">
          投稿する
        </Button>
      </form>
    </div>
  );
}
