import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useFocusStatus, useFocusWork } from "../../app/FocusLayout";
import { ApiError } from "../../api/client";
import type { MyReview } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { StickyPaper } from "../../components/StickyPaper";
import { PinList } from "../../features/reviews/PinList";
import { useReview, useSaveReview, useSubmitReview } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";
import { NotFoundPage } from "../not-found/NotFoundPage";

/**
 * S-09 付箋を見直して送る（docs/05_screens.md）。文章の欄はなく、付箋を見直して紙飛行機で送る。
 * 送ったら、作品のページ（みんなのレビュー）へ移る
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
  const navigate = useNavigate();
  const pins = review.pins ?? [];
  const p = review.project;
  const draft = review.status === "draft";
  const editableUntil = review.editable_until;
  const locked =
    review.status === "submitted" &&
    editableUntil !== null &&
    new Date(editableUntil).getTime() < Date.now();

  const setWork = useFocusWork();
  useEffect(() => {
    setWork(p ? { title: p.title, url: p.deploy_url } : null);
    return () => setWork(null);
  }, [setWork, p]);
  // 匿名にするかは、選んだらすぐ保存する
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
    try {
      await submit.mutateAsync();
      // 送ったら、作品のページで、みんなのレビューと一緒に見せる
      navigate(p ? `/projects/${p.slug}` : "/", { state: { sent: true } });
    } catch {
      // エラーは上に出す
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6">
      <header className="flex items-baseline gap-3">
        <h1 className="text-2xl font-black">{p?.title ?? "レビュー"}</h1>
        <span className="text-sm text-gray-600">付箋{pins.length}枚</span>
      </header>

      {locked && <p>送ってから時間がたったので、もう変えられません。</p>}
      <FormAlert message={formMessage(submit.error) ?? formMessage(save.error)} />

      {pins.length > 0 ? (
        <PinList reviewId={review.id} pins={pins} editable={draft} />
      ) : (
        <StickyPaper className="max-w-sm" sheetClassName="p-5">
          <p className="font-bold">まだ付箋がありません</p>
        </StickyPaper>
      )}

      {!locked && (
        <form
          onSubmit={(e) => void onSubmit(e)}
          className="flex flex-wrap items-center gap-3 border-t border-gray-200 pt-5"
        >
          <label className="mr-auto flex min-h-11 items-center gap-[11px] text-sm">
            <input
              type="checkbox"
              className="check"
              checked={anonymous}
              onChange={(e) => {
                setAnonymous(e.target.checked);
                save.mutate({ is_anonymous: e.target.checked });
              }}
            />
            匿名で出す
          </label>
          {draft && p && (
            <Link
              to={`/projects/${p.slug}/try`}
              aria-label="付箋を足す"
              title="付箋を足す"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-gray-300 bg-white hover:border-ink"
            >
              <Icon name="plus" size={22} />
            </Link>
          )}
          {draft && (
            <button
              type="submit"
              aria-label={`付箋${pins.length}枚を送る`}
              title="送る"
              disabled={submit.isPending || pins.length === 0}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-dark disabled:opacity-40"
            >
              <Icon name="send" size={22} />
            </button>
          )}
        </form>
      )}
    </div>
  );
}
