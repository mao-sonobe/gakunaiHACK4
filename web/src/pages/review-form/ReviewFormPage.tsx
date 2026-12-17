import { useFocusStatus } from "../../app/FocusLayout";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { MyReview, ReviewInput } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { TextArea } from "../../components/TextArea";
import { Thumbnail } from "../../components/Thumbnail";
import { PinList } from "../../features/reviews/PinList";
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

  // 保存の状態は、右上（ヘッダー）に出す
  const setStatus = useFocusStatus();
  const saving = save.isPending;
  const saved = savedAt !== null;
  useEffect(() => {
    if (submit.isSuccess || locked) setStatus(null);
    else if (saving) setStatus({ text: "保存しています", done: false });
    else if (save.isError) setStatus({ text: "保存できませんでした", done: false });
    else if (saved)
      setStatus({ text: submitted ? "変更を保存しました" : "下書きを保存しました", done: true });
    return () => setStatus(null);
  }, [setStatus, submit.isSuccess, locked, saving, save.isError, saved, submitted]);

  if (submit.isSuccess) return <Submitted review={review} />;

  const errors = { ...fieldErrors(save.error), ...fieldErrors(submit.error), ...localErrors };
  const p = review.project;

  return (
    <div className="grid gap-x-[41px] gap-y-6 lg:grid-cols-[minmax(0,1fr)_351px] lg:pr-px">
      <header className="lg:col-span-2">
        {p && <p className="text-sm font-normal text-gray-600">レビューを書く</p>}
        <h1 className="text-2xl font-black">{p?.title ?? "レビューを書く"}</h1>
      </header>

      {locked ? (
        <p>このレビューは提出から時間がたったので、もう変更できません。</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-7">
          <FormAlert message={formMessage(submit.error) ?? formMessage(save.error)} />
          <TextArea
            label="1つ直すなら"
            hint="いちばん直してほしいところを1つだけ。どの画面で、何をしたら、どうなったかを書くと伝わります。"
            required
            countMin={review.rules?.one_fix_min}
            className="h-[133px]"
            value={values.one_fix}
            error={errors.one_fix}
            onChange={(e) => set("one_fix", e.target.value)}
          />
          <fieldset>
            <legend className="mb-[15px] text-[13px] font-bold leading-5 text-gray-700">
              次の2つは、どちらか1つを書いてください。
            </legend>
            <div className="grid items-start gap-x-[21px] gap-y-6 sm:grid-cols-2">
              <TextArea
                label="詰まったところ"
                hint="分からなかった、迷ったところ"
                hintInside
                className="h-[132px]"
                value={values.stuck_point}
                error={errors.stuck_point}
                onChange={(e) => set("stuck_point", e.target.value)}
              />
              <TextArea
                label="良かったところ"
                hint="残してほしいところ"
                hintInside
                className="h-[132px]"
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
            hintInside
            className="h-[105px]"
            value={values.free_text}
            error={errors.free_text}
            onChange={(e) => set("free_text", e.target.value)}
          />
          <label className="-mt-[3px] mb-0.5 flex min-h-11 items-center gap-[11px] text-md">
            <input
              type="checkbox"
              className="check"
              checked={values.is_anonymous}
              onChange={(e) => set("is_anonymous", e.target.checked)}
            />
            匿名で出す（作者に名前を見せません）
          </label>

          <div className="flex flex-wrap items-center gap-4 border-t border-gray-200 pt-[21px]">
            {submitted ? (
              <Button
                type="button"
                className="min-h-[50px] w-[207px] font-black"
                onClick={() => void flush()}
                disabled={save.isPending}
              >
                変更を保存する
              </Button>
            ) : (
              <Button
                type="submit"
                className="min-h-[50px] w-[207px] font-black"
                disabled={submit.isPending}
              >
                提出する
              </Button>
            )}
            <p className="text-hint text-gray-600">
              {submitted && editableUntil
                ? `提出済みです。${new Date(editableUntil).toLocaleString("ja-JP")}まで直せます。`
                : review.rules && `提出してから${review.rules.edit_hours}時間は編集できます。`}
            </p>
          </div>
        </form>
      )}
      <Aside review={review} editable={review.status === "draft"} />
    </div>
  );
}

/** 横に出す、付箋を貼った画面と、貼った付箋 */
function Aside({ review, editable }: { review: MyReview; editable: boolean }) {
  const p = review.project;
  const pins = review.pins ?? [];
  if (!p && pins.length === 0) return null;
  return (
    <aside aria-label="作品と付箋" className="flex flex-col gap-[19px] lg:-mt-0.5">
      {p && (
        <div className="card overflow-hidden">
          <Thumbnail
            slug={p.slug}
            url={p.thumbnail_url}
            pins={pins.length}
            kind="form"
            className="hidden aspect-[349/207] w-full lg:block"
          />
          <p className="flex min-h-[74px] items-center justify-between gap-3 pl-4 pr-[18px]">
            <code className="truncate font-mono text-sm font-normal text-gray-600">
              {pins[0]?.page_path ?? "/"}
            </code>
            <a
              href={p.deploy_url}
              target="_blank"
              rel="noopener noreferrer"
              className="link flex min-h-11 shrink-0 items-center text-[13px]"
            >
              作品を開く
            </a>
          </p>
        </div>
      )}
      {pins.length > 0 && <PinList reviewId={review.id} pins={pins} editable={editable} />}
    </aside>
  );
}

function Submitted({ review }: { review: MyReview }) {
  const { data: targets } = useReviewTargets(true);
  const p = review.project;
  const next = (targets ?? []).filter((t) => t.slug !== p?.slug).slice(0, 3);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-black">ありがとうございます</h1>
      <p role="status" className="rounded-lg bg-note-light p-5">
        {p ? `${p.title}へのレビューを提出しました。` : "レビューを提出しました。"}
        自分の作品を登録していれば、届いたレビューが読めるようになります。
      </p>
      {next.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-black">レビューを待っている作品</h2>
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
