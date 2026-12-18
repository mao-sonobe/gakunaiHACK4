import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { UnlockedReview, UpdateLogDraft, UpdateLogInput } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextArea } from "../../components/TextArea";
import { TextField } from "../../components/TextField";
import {
  useCreateUpdateLog,
  useDeleteUpdateLogDraft,
  useUpdateLogDrafts,
} from "../../features/improve/useImprove";
import { useProjectReviews } from "../../features/reviews/useReviews";
import { fieldErrors, formMessage } from "../../lib/errors";
import { relativeTime } from "../../lib/time";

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
  const drafts = useUpdateLogDrafts(slug);
  const removeDraft = useDeleteUpdateLogDraft(slug);
  const [params] = useSearchParams();
  const [draftId, setDraftId] = useState<string | null>(null);

  const applyDraft = (d: UpdateLogDraft) => {
    setDraftId(d.id);
    setLocalErrors({});
    setValues({
      title: d.title,
      body: d.body,
      change_url: d.change_url ?? "",
      review_ids: d.review_ids,
    });
  };

  // AIが返したURL（?draft=）で開いたときは、その下書きを最初から入れておく
  const wanted = params.get("draft");
  const [applied, setApplied] = useState(false);
  useEffect(() => {
    if (applied || !wanted || !drafts.data) return;
    const d = drafts.data.find((x) => x.id === wanted);
    if (d) applyDraft(d);
    setApplied(true);
  }, [applied, wanted, drafts.data]);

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
      ...(draftId ? { draft_id: draftId } : {}),
    });
  };

  const back = (
    <Link to={`/projects/${slug}/dashboard?tab=improve`} className="link">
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
        {back}
      </header>
      {(drafts.data?.length ?? 0) > 0 && (
        <section
          className="card flex max-w-3xl flex-col gap-3 p-5 sm:p-8"
          aria-labelledby="drafts-heading"
        >
          <h2 id="drafts-heading" className="font-bold">
            AIが作った下書き
          </h2>
          <p className="text-sm">
            自分のAIから送った下書きです。まだだれにも見えていません。使うとフォームに入るので、中身を確かめてから投稿してください。
          </p>
          <ul className="flex flex-col gap-2">
            {drafts.data?.map((d) => (
              <li
                key={d.id}
                className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded border p-3 ${
                  draftId === d.id ? "border-ink bg-note-light" : "border-gray-200"
                }`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{d.title}</span>
                  <span className="text-hint text-gray-600">
                    {d.source || "AI"}から・{relativeTime(d.created_at)}
                  </span>
                </span>
                <button
                  type="button"
                  className="btn btn-outline min-h-11 px-4"
                  aria-label={`「${d.title}」の下書きを使う`}
                  onClick={() => applyDraft(d)}
                >
                  {draftId === d.id ? "使っています" : "この下書きを使う"}
                </button>
                <button
                  type="button"
                  className="min-h-11 px-2 text-sm text-danger underline underline-offset-4"
                  aria-label={`「${d.title}」の下書きを消す`}
                  disabled={removeDraft.isPending}
                  onClick={() => {
                    if (draftId === d.id) setDraftId(null);
                    removeDraft.mutate(d.id);
                  }}
                >
                  消す
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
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
