import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { MyReview, ReviewInput } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextArea } from "../../components/TextArea";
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
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        {p?.thumbnail_url && (
          <img src={p.thumbnail_url} alt="" className="h-16 w-28 rounded object-cover" />
        )}
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold">{p ? `${p.title}へのレビュー` : "レビューを書く"}</h1>
          {p && (
            <a
              href={p.deploy_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand underline"
            >
              作品を開く（新しいタブ）
            </a>
          )}
        </div>
      </header>

      {(review.pins ?? []).length > 0 && (
        <section aria-labelledby="my-pins" className="flex flex-col gap-2">
          <h2 id="my-pins" className="text-lg font-bold">
            作品に貼った付箋（{review.pins?.length}枚）
          </h2>
          <ol className="flex flex-col gap-2">
            {review.pins?.map((pin, i) => (
              <li key={pin.id} className="flex gap-3 rounded border border-gray-300 bg-white p-2">
                {pin.screenshot_url && (
                  <img
                    src={pin.screenshot_url}
                    alt={`付箋${i + 1}を貼った画面`}
                    className="h-20 w-32 rounded object-cover object-top"
                  />
                )}
                <div className="flex flex-col">
                  <span className="text-sm text-gray-600">
                    {i + 1}．{pin.page_path}
                  </span>
                  <span>{pin.comment}</span>
                </div>
              </li>
            ))}
          </ol>
          <p className="text-sm text-gray-600">
            付箋はそのまま作者に届きます。下には、全体を通して一番伝えたいことを書いてください。
          </p>
        </section>
      )}

      {locked ? (
        <p>このレビューは提出から時間がたったので、もう変更できません。</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <FormAlert message={formMessage(submit.error) ?? formMessage(save.error)} />
          <TextArea
            label="1つ直すなら"
            hint="いちばん直してほしいところを1つだけ。どの画面で、何をしたら、どうなったかを書くと伝わります"
            required
            value={values.one_fix}
            error={errors.one_fix}
            onChange={(e) => set("one_fix", e.target.value)}
          />
          <TextArea
            label="詰まったところ"
            hint="分からなかった、迷ったところ"
            requiredNote="どちらか1つ必須"
            value={values.stuck_point}
            error={errors.stuck_point}
            onChange={(e) => set("stuck_point", e.target.value)}
          />
          <TextArea
            label="良かったところ"
            hint="残してほしいところ"
            requiredNote="どちらか1つ必須"
            value={values.good_point}
            error={errors.good_point}
            onChange={(e) => set("good_point", e.target.value)}
          />
          <TextArea
            label="自由記述"
            hint="そのほか何でも"
            value={values.free_text}
            error={errors.free_text}
            onChange={(e) => set("free_text", e.target.value)}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={values.is_anonymous}
              onChange={(e) => set("is_anonymous", e.target.checked)}
            />
            匿名で出す（作者に名前を見せない）
          </label>

          <div className="flex flex-wrap items-center gap-4">
            {submitted ? (
              <Button type="button" onClick={() => void flush()} disabled={save.isPending}>
                変更を保存する
              </Button>
            ) : (
              <Button type="submit" disabled={submit.isPending}>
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
    </div>
  );
}

function Submitted({ review }: { review: MyReview }) {
  const { data: targets } = useReviewTargets(true);
  const p = review.project;
  const next = (targets ?? []).filter((t) => t.slug !== p?.slug).slice(0, 3);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">ありがとうございます</h1>
      <p role="status">
        {p ? `${p.title}へのレビューを提出しました。` : "レビューを提出しました。"}
        自分の作品を登録していれば、届いたレビューが読めるようになります。
      </p>
      {next.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-bold">レビューを待っている作品</h2>
          <ul className="flex flex-col gap-1">
            {next.map((t) => (
              <li key={t.slug}>
                <Link to={`/projects/${t.slug}`} className="text-brand underline">
                  {t.title}
                </Link>
                <span className="ml-2 text-sm text-gray-600">{t.summary}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {p && (
        <Link to={`/projects/${p.slug}`} className="text-brand underline">
          作品のページに戻る
        </Link>
      )}
    </div>
  );
}
