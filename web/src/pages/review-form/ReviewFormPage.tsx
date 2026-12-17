import { useFocusStatus } from "../../app/FocusLayout";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { MyReview } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { StickyPaper } from "../../components/StickyPaper";
import { Thumbnail } from "../../components/Thumbnail";
import { PinList } from "../../features/reviews/PinList";
import {
  useReview,
  useReviewTargets,
  useSaveReview,
  useSubmitReview,
} from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";
import { NotFoundPage } from "../not-found/NotFoundPage";

/**
 * S-09 付箋を見直して送る。レビューは付箋で書くので、文章の欄はない（docs/05_screens.md）。
 * 前に文章の欄で書かれたレビューは、作者の画面でそのまま読める
 */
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
  const [anonymous, setAnonymous] = useState(review.is_anonymous);
  const save = useSaveReview(review.id);
  const submit = useSubmitReview(review.id);
  const pins = review.pins ?? [];
  const p = review.project;

  const submitted = submit.data?.status === "submitted" || review.status === "submitted";
  const editableUntil = submit.data?.editable_until ?? review.editable_until;
  const locked =
    review.status === "submitted" &&
    editableUntil !== null &&
    new Date(editableUntil).getTime() < Date.now();

  // 名前を出すかどうかは、選んだらすぐ保存する
  const setStatus = useFocusStatus();
  useEffect(() => {
    if (save.isPending) setStatus({ text: "保存しています", done: false });
    else if (save.isError) setStatus({ text: "保存できませんでした", done: false });
    else if (save.isSuccess) setStatus({ text: "保存しました", done: true });
    return () => setStatus(null);
  }, [setStatus, save.isPending, save.isError, save.isSuccess]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (pins.length === 0) return;
    if (
      !window.confirm(
        `付箋${pins.length}枚を送ります。送ったあとは付箋を足したり、はがしたりできません。送りますか？`,
      )
    )
      return;
    try {
      await submit.mutateAsync();
    } catch {
      // エラーは上に出す
    }
  };

  if (submit.isSuccess) return <Submitted review={review} />;

  return (
    <div className="mx-auto flex w-full max-w-[640px] flex-col gap-6">
      <header>
        {p && <p className="text-sm font-normal text-gray-600">{p.title}</p>}
        <h1 className="text-2xl font-black">{submitted ? "送った付箋" : "付箋を見直して送る"}</h1>
      </header>

      {locked && <p>このレビューは送ってから時間がたったので、もう変更できません。</p>}
      <FormAlert message={formMessage(submit.error) ?? formMessage(save.error)} />

      {pins.length > 0 ? (
        <PinList reviewId={review.id} pins={pins} editable={review.status === "draft"} />
      ) : (
        <StickyPaper sheetClassName="flex flex-col gap-2 p-5">
          <p className="font-bold">まだ付箋がありません</p>
          <p className="paper-sub text-sm">
            作品を使いながら、気になったところに付箋を貼ってください。付箋が1枚以上あると送れます。
          </p>
        </StickyPaper>
      )}

      {p && review.status === "draft" && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to={`/projects/${p.slug}/try`} className="btn btn-outline">
            <Icon name="pin" />
            付箋を足す
          </Link>
          <a
            href={p.deploy_url}
            target="_blank"
            rel="noopener noreferrer"
            className="link flex min-h-11 items-center gap-1 text-sm"
          >
            作品のサイトを開く
            <Icon name="external" size={14} />
          </a>
        </div>
      )}

      {!locked && (
        <form
          onSubmit={(e) => void onSubmit(e)}
          className="flex flex-col gap-4 border-t border-gray-200 pt-5"
        >
          <label className="flex min-h-11 items-center gap-[11px] text-md">
            <input
              type="checkbox"
              className="check"
              checked={anonymous}
              onChange={(e) => {
                setAnonymous(e.target.checked);
                save.mutate({ is_anonymous: e.target.checked });
              }}
            />
            匿名で出す（作者に名前を見せません）
          </label>
          {!submitted && (
            <div className="flex flex-wrap items-center gap-4">
              <Button
                type="submit"
                className="min-h-[50px] w-[207px] font-black"
                disabled={submit.isPending || pins.length === 0}
              >
                付箋を送る
              </Button>
              <p className="text-hint text-gray-600">
                {review.rules &&
                  `送ってから${review.rules.edit_hours}時間は、匿名にするかを変えられます。`}
              </p>
            </div>
          )}
          {submitted && editableUntil && (
            <p className="text-hint text-gray-600">
              {`送りました。${new Date(editableUntil).toLocaleString("ja-JP")}まで、匿名にするかを変えられます。`}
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
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-black">ありがとうございます</h1>
      <p role="status" className="rounded-lg bg-note-light p-5">
        {p ? `${p.title}に付箋を送りました。` : "付箋を送りました。"}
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
