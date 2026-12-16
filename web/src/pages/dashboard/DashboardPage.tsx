import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useProject } from "../../features/projects/useProjects";
import { LockedReviewCard, ReviewCard } from "../../features/reviews/ReviewCard";
import { useProjectReviews, useReviewFeedback } from "../../features/reviews/useReviews";
import { NotFoundPage } from "../not-found/NotFoundPage";

/** S-08 作品ダッシュボード（作者用）。いまはレビュータブだけ */
export function DashboardPage() {
  const { slug = "" } = useParams();
  const project = useProject(slug);
  const isMember = Boolean(project.data?.my_role);
  const reviews = useProjectReviews(slug, isMember);
  const { helpful, status } = useReviewFeedback(slug);

  if (project.isPending) return <p>読み込んでいます</p>;
  if (project.error instanceof ApiError && project.error.status === 404) return <NotFoundPage />;
  if (!project.data) return <p role="alert">作品を読み込めませんでした。</p>;
  if (!isMember) return <p>このページは作品のメンバーだけが見られます。</p>;

  const list = reviews.data?.reviews ?? [];
  const unlock = reviews.data?.unlock;
  const readable = list.filter((r) => !r.locked).length;
  const busy = helpful.isPending || status.isPending;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{project.data.title}のダッシュボード</h1>
        <Link to={`/projects/${slug}`} className="text-brand underline">
          作品のページを見る
        </Link>
      </header>

      <section className="flex flex-col gap-3" aria-labelledby="reviews-heading">
        <h2 id="reviews-heading" className="text-xl font-bold">
          レビュー
        </h2>
        {reviews.isPending ? (
          <p>読み込んでいます</p>
        ) : reviews.error ? (
          <p role="alert" className="text-danger">
            レビューを読み込めませんでした。時間をおいて開き直してください。
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4 rounded bg-brand-light p-4">
              <p>
                読めるレビュー{readable}件／届いたレビュー{list.length}件
                {unlock?.next_action && (
                  <>
                    <br />
                    {unlock.next_action}
                  </>
                )}
              </p>
              {(unlock?.locked_count ?? 0) > 0 && (
                <Link
                  to="/?sort=needs_review"
                  className="rounded bg-brand px-4 py-2 text-white hover:bg-brand-dark"
                >
                  レビューを書く
                </Link>
              )}
            </div>
            {list.length === 0 ? (
              <p>まだレビューは届いていません。作品のページを共有して、使ってもらいましょう。</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {list.map((r) => (
                  <li key={r.id}>
                    {r.locked ? (
                      <LockedReviewCard review={r} />
                    ) : (
                      <ReviewCard
                        review={r}
                        busy={busy}
                        onHelpful={(on) => helpful.mutate({ id: r.id, on })}
                        onStatus={(value) => status.mutate({ id: r.id, value })}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>
    </div>
  );
}
