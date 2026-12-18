import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { UnlockedReview } from "../../api/types";
import { ApiError } from "../../api/client";
import { ImproveTab } from "../../features/improve/ImproveTab";
import { DataTab } from "../../features/insights/DataTab";
import { useProject } from "../../features/projects/useProjects";
import { ReviewCard } from "../../features/reviews/ReviewCard";
import { useProjectReviews, useReviewFeedback } from "../../features/reviews/useReviews";
import { VoiceBoard } from "../../features/reviews/VoiceBoard";
import { NotFoundPage } from "../not-found/NotFoundPage";

const tabs = [
  { id: "reviews", label: "レビュー" },
  { id: "data", label: "データ" },
  { id: "improve", label: "改善" },
] as const;
type TabId = (typeof tabs)[number]["id"];

/** S-08 作品ダッシュボード（作者用）。設定タブはまだない */
export function DashboardPage() {
  const { slug = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab");
  const tab: TabId = asked === "improve" || asked === "data" ? asked : "reviews";
  const project = useProject(slug);
  const isMember = Boolean(project.data?.my_role);

  if (project.isPending) return <p>読み込んでいます</p>;
  if (project.error instanceof ApiError && project.error.status === 404) return <NotFoundPage />;
  if (!project.data) return <p role="alert">作品を読み込めませんでした。</p>;
  if (!isMember) return <p>このページは作品のメンバーだけが見られます。</p>;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap gap-x-5">
          <Link to={`/projects/${slug}`} className="link">
            作品のページを見る
          </Link>
          <Link to={`/projects/${slug}/widget`} className="link">
            ウィジェットの設定
          </Link>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="ダッシュボード"
        className="flex gap-7 border-b border-gray-200"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            onClick={() => setParams(t.id === "reviews" ? {} : { tab: t.id }, { replace: true })}
            className="tab"
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "reviews" ? (
          <ReviewsTab slug={slug} />
        ) : tab === "data" ? (
          <DataTab slug={slug} />
        ) : (
          <ImproveTab slug={slug} repoUrl={project.data.repo_url} />
        )}
      </div>
    </div>
  );
}

function ReviewsTab({ slug }: { slug: string }) {
  const reviews = useProjectReviews(slug);
  const { helpful, status, fixed } = useReviewFeedback(slug);
  const [fullOpen, setFullOpen] = useState(false);
  const list = reviews.data?.reviews ?? [];
  const unlock = reviews.data?.unlock;
  const readable = list.filter((r): r is UnlockedReview => !r.locked);
  const busy = helpful.isPending || status.isPending || fixed.isPending;

  // 開いた付箋から、そのレビューの全文へ移る
  const readAll = (ids: string[]) => {
    setFullOpen(true);
    requestAnimationFrame(() => {
      const el = document.getElementById(`review-${ids[0]}`);
      el?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      el?.focus({ preventScroll: true });
    });
  };

  if (reviews.isPending) return <p>読み込んでいます</p>;
  if (reviews.error) {
    return (
      <p role="alert" className="text-danger">
        レビューを読み込めませんでした。時間をおいて開き直してください。
      </p>
    );
  }
  if (list.length === 0) {
    return <p>まだレビューは届いていません。作品のページを共有して、使ってもらいましょう。</p>;
  }

  return (
    <div className="flex flex-col gap-14">
      <VoiceBoard
        reviews={list}
        nextAction={unlock?.next_action ?? null}
        busy={busy}
        onFixed={(ids, on) => fixed.mutate({ ids, on })}
        onReviewFixed={(ids, on) =>
          ids.forEach((id) => status.mutate({ id, value: on ? "done" : "none" }))
        }
        onReadAll={readAll}
      />

      {readable.length > 0 && (
        <details
          open={fullOpen}
          onToggle={(e) => setFullOpen(e.currentTarget.open)}
          className="flex flex-col gap-4"
        >
          <summary className="cursor-pointer text-lg font-bold">
            レビューの全文（{readable.length}件）
          </summary>
          <ul className="mt-4 flex flex-col gap-3">
            {readable.map((r) => (
              <li key={r.id} id={`review-${r.id}`} tabIndex={-1} className="outline-none">
                <ReviewCard
                  review={r}
                  busy={busy}
                  onHelpful={(on) => helpful.mutate({ id: r.id, on })}
                  onStatus={(value) => status.mutate({ id: r.id, value })}
                />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
