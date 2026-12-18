import { Link } from "react-router-dom";
import type { MyReviewSummary } from "../../api/types";
import { ProjectCard } from "../../components/ProjectCard";
import { usePickTo } from "../../features/home/PickSheet";
import { useMyReviews } from "../../features/me/useMe";
import { useSupportedProjects } from "../../features/projects/useProjects";
import { authorStatusLabels } from "../../features/reviews/ReviewCard";
import { relativeTime } from "../../lib/time";

/** S-21 自分でレビューした作品（自分がレビューを送った作品と、そのレビューのようす） */
export function SupportingPage() {
  const { data, isPending, isError } = useSupportedProjects();
  const reviews = useMyReviews();
  const pickTo = usePickTo();
  // 作品ごとに、送ったレビューのうち新しいもの
  const latest = new Map<string, MyReviewSummary>();
  for (const r of reviews.data?.reviews ?? []) {
    if (r.status !== "submitted" || !r.submitted_at) continue;
    const prev = latest.get(r.project.slug);
    if (!prev || (prev.submitted_at ?? "") < r.submitted_at) latest.set(r.project.slug, r);
  }
  return (
    <section aria-labelledby="supporting-heading" className="flex flex-col gap-[29px] sm:pt-[9px]">
      <div className="flex flex-col gap-2">
        <h1 id="supporting-heading" className="text-2xl font-black">
          自分でレビューした作品
        </h1>
        <p className="text-sm text-gray-600">
          自分がレビューを送った作品です。レビューした日が新しい順に並べ、作者がどう対応したかも出します。
        </p>
      </div>
      {isPending && <p>読み込んでいます</p>}
      {isError && (
        <p role="alert" className="text-danger">
          作品を読み込めませんでした。時間をおいて開き直してください。
        </p>
      )}
      {data && data.length === 0 && (
        <div className="flex flex-col items-start gap-4 rounded-lg border border-dashed border-gray-400 p-8">
          <p>まだレビューした作品はありません。</p>
          <Link to={pickTo} className="btn btn-ink px-[21px]">
            レビューを書く
          </Link>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p) => {
            const r = latest.get(p.slug);
            return (
              <ProjectCard key={p.id} project={p}>
                {r && (
                  <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                    <span className="text-gray-600">
                      {relativeTime(r.submitted_at ?? "")}にレビュー
                    </span>
                    <span>作者の対応：{authorStatusLabels[r.author_status]}</span>
                    {r.helpful_count > 0 && <span className="pill">役に立った</span>}
                    {r.led_to_update && (
                      <span className="pill bg-note-light text-ink">更新につながった</span>
                    )}
                  </p>
                )}
              </ProjectCard>
            );
          })}
        </ul>
      )}
    </section>
  );
}
