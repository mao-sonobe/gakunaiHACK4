import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { MyReview, ReviewInput } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { TextArea } from "../../components/TextArea";
import { PinNumber, Thumbnail } from "../../components/Thumbnail";
import {
  useReview,
  useReviewTargets,
  useSaveReview,
  useSubmitReview,
} from "../../features/reviews/useReviews";
import { fieldErrors, formMessage } from "../../lib/errors";
import { NotFoundPage } from "../not-found/NotFoundPage";

const AUTOSAVE_MS = 2000;

const toInput = (r: MyReview): ReviewInput => ({
  one_fix: r.one_fix ?? "",
  stuck_point: r.stuck_point ?? "",
  good_point: r.good_point ?? "",
  free_text: r.free_text ?? "",
  is_anonymous: r.is_anonymous,
});

/** 提出の前に分かる間違いだけを見る。文字数の下限は設定で変わるのでサーバーに任せる */
export function checkReviewInput(v: ReviewInput): Record<string, string> {
  const e: Record<string, string> = {};
  if (v.one_fix.trim() === "") e.one_fix = "1つ直すならを入力してください";
  if (v.stuck_point.trim() === "" && v.good_point.trim() === "")
    e.stuck_point = "詰まったところか良かったところの、どちらかを入力してください";
  return e;
}

/** S-09 レビューの作成・編集 */
export function ReviewFormPage() {
  const { id = "" } = useParams();
  const { data: review, isPending, error } = useReview(id);

  if (isPending) return <p>読み込んでいます</p>;
  if (error instanceof ApiError && (error.status === 404 || error.status === 403))
    return <NotFoundPage />;
  if (error || !review)
    return <FormAlert message="レビューを読み込めませんでした。時間をおいて開き直してください。" />;
  return <ReviewForm key={review.id} review={review} />;
}

function ReviewForm({ review }: { review: MyReview }) {
  const [values, setValues] = useState<ReviewInput>(() => toInput(review));
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const save = useSaveReview(review.id);
  const submit = useSubmitReview(review.id);
  const timer = useRef<number | null>(null);
  const dirty = useRef(false);

  const submitted = submit.data?.status === "submitted" || review.status === "submitted";
  const editableUntil = submit.data?.editable_until ?? review.editable_until;
  const locked =
    review.status === "submitted" &&
    editableUntil !== null &&
    new Date(editableUntil).getTime() < Date.now();

  const flush = async () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    if (!dirty.current) return;
    dirty.current = false;
    await save.mutateAsync(values);
    setSavedAt(new Date());
  };

  // 入力が止まって2秒たったら保存する
  useEffect(() => {
    if (!dirty.current || locked) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      dirty.current = false;
      save.mutate(values, { onSuccess: () => setSavedAt(new Date()) });
    }, AUTOSAVE_MS);
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
    // save は毎回変わるので入れない
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [values, locked]);

  const set = <K extends keyof ReviewInput>(key: K, value: ReviewInput[K]) => {
    dirty.current = true;
    setValues((v) => ({ ...v, [key]: value }));
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = checkReviewInput(values);
    setLocalErrors(errs);
    if (Object.keys(errs).length > 0) return;
    if (
      !window.confirm(
        "提出したあとも、しばらくは直せます。そのあとは変更できません。提出しますか？",
      )
    )
      return;
    try {
      await flush();
      await submit.mutateAsync();
    } catch {
      // エラーはフォームの上に出す
    }
  };

  if (submit.isSuccess) return <Submitted review={review} />;

  const errors = { ...fieldErrors(save.error), ...fieldErrors(submit.error), ...localErrors };
  const p = review.project;

  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <h1 className="text-2xl font-extrabold lg:col-span-2">
        {p ? `${p.title}へのレビュー` : "レビューを書く"}
      </h1>

      {locked ? (
        <p>このレビューは提出から時間がたったので、もう変更できません。</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-8">
          <FormAlert message={formMessage(submit.error) ?? formMessage(save.error)} />
          <TextArea
            label="1つ直すなら"
            hint="いちばん直してほしいところを1つだけ。どの画面で、何をしたら、どうなったかを書くと伝わります"
            required
            value={values.one_fix}
            error={errors.one_fix}
            onChange={(e) => set("one_fix", e.target.value)}
          />
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-3 text-sm font-bold text-gray-700">
              次の2つは、どちらか1つを書いてください。
            </legend>
            <div className="grid items-start gap-6 sm:grid-cols-2">
              <TextArea
                label="詰まったところ"
                hint="分からなかった、迷ったところ"
                value={values.stuck_point}
                error={errors.stuck_point}
                onChange={(e) => set("stuck_point", e.target.value)}
              />
              <TextArea
                label="良かったところ"
                hint="残してほしいところ"
                value={values.good_point}
                error={errors.good_point}
                onChange={(e) => set("good_point", e.target.value)}
              />
            </div>
          </fieldset>
          <TextArea
            label="自由記述"
            requiredNote="任意"
            hint="そのほか何でも"
            value={values.free_text}
            error={errors.free_text}
            onChange={(e) => set("free_text", e.target.value)}
          />
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              className="h-5 w-5 accent-ink"
              checked={values.is_anonymous}
              onChange={(e) => set("is_anonymous", e.target.checked)}
            />
            匿名で出す（作者に名前を見せない）
          </label>

          <div className="flex flex-wrap items-center gap-4 border-t border-gray-200 pt-6">
            {submitted ? (
              <Button type="button" onClick={() => void flush()} disabled={save.isPending}>
                変更を保存する
              </Button>
            ) : (
              <Button type="submit" disabled={submit.isPending} className="px-12">
                提出する
              </Button>
            )}
            <p aria-live="polite" className="text-sm text-gray-600">
              {save.isPending ? "保存しています" : savedAt ? "保存しました" : ""}
            </p>
          </div>
          {submitted && editableUntil && (
            <p className="text-sm text-gray-600">
              提出済みです。{new Date(editableUntil).toLocaleString("ja-JP")}まで直せます。
            </p>
          )}
        </form>
      )}
      <Aside review={review} />
    </div>
  );
}

/** 横に出す、作品へのリンクと貼った付箋 */
function Aside({ review }: { review: MyReview }) {
  const p = review.project;
  const pins = review.pins ?? [];
  if (!p && pins.length === 0) return null;
  return (
    <aside aria-label="作品と付箋" className="flex flex-col gap-6">
      {p && (
        <div className="card overflow-hidden">
          <Thumbnail
            slug={p.slug}
            url={p.thumbnail_url}
            pins={pins.length}
            className="hidden aspect-[5/3] w-full lg:block"
          />
          <p className="px-4 py-2">
            <a
              href={p.deploy_url}
              target="_blank"
              rel="noopener noreferrer"
              className="link flex min-h-11 items-center gap-1 text-sm"
            >
              作品を開く（新しいタブ）
              <Icon name="external" size={14} />
            </a>
            {review.status === "draft" && (
              <Link
                to={`/reviews/${review.id}/preview`}
                className="link flex min-h-11 items-center gap-1 text-sm"
              >
                <Icon name="pin" size={14} />
                この画面で使いながら付箋を貼る
              </Link>
            )}
          </p>
        </div>
      )}
      {pins.length > 0 && (
        <section aria-label={`貼った付箋（${pins.length}枚）`} className="flex flex-col gap-2.5">
          <h2 className="flex items-baseline justify-between font-bold">
            貼った付箋
            <span className="text-sm font-normal text-gray-600">{pins.length}枚</span>
          </h2>
          <ol className="flex flex-col gap-2.5">
            {pins.map((pin, i) => (
              <li key={pin.id} className="note flex gap-3 text-sm">
                <PinNumber n={i + 1} />
                <span className="min-w-0">
                  <code className="block truncate text-xs text-gray-700">{pin.page_path}</code>
                  {pin.comment}
                  {pin.screenshot_url && (
                    <img
                      src={pin.screenshot_url}
                      alt={`付箋${i + 1}を貼った画面`}
                      loading="lazy"
                      className="mt-2 w-full rounded border border-gray-300"
                    />
                  )}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-sm text-gray-600">
            付箋はそのまま作者に届きます。フォームには、全体を通していちばん伝えたいことを書いてください。
          </p>
        </section>
      )}
    </aside>
  );
}

function Submitted({ review }: { review: MyReview }) {
  const { data: targets } = useReviewTargets(true);
  const p = review.project;
  const next = (targets ?? []).filter((t) => t.slug !== p?.slug).slice(0, 3);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-extrabold">ありがとうございます</h1>
      <p role="status" className="rounded-lg bg-note-light p-5">
        {p ? `${p.title}へのレビューを提出しました。` : "レビューを提出しました。"}
        自分の作品を登録していれば、届いたレビューが読めるようになります。
      </p>
      {next.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-bold">レビューを待っている作品</h2>
          <ul className="grid gap-4 sm:grid-cols-3">
            {next.map((t) => (
              <li
                key={t.slug}
                className="card relative overflow-hidden focus-within:border-ink hover:border-ink"
              >
                <Thumbnail slug={t.slug} url={t.thumbnail_url} className="aspect-[5/2] w-full" />
                <div className="p-4">
                  <Link
                    to={`/projects/${t.slug}`}
                    className="font-bold after:absolute after:inset-0"
                  >
                    {t.title}
                  </Link>
                  <p className="text-sm text-gray-700">{t.summary}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {p && (
        <Link to={`/projects/${p.slug}`} className="link">
          作品のページに戻る
        </Link>
      )}
    </div>
  );
}
