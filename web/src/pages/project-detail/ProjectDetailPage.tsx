import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { useProject } from "../../features/projects/useProjects";
import { useVisitorReviews } from "../../features/reviews/useReviews";
import { WidgetReviewButton } from "../../features/widget/WidgetReviewButton";
import { originLabels } from "../../lib/labels";
import { relativeTime } from "../../lib/time";
import { NotFoundPage } from "../not-found/NotFoundPage";

/** S-02 作品詳細 */
export function ProjectDetailPage() {
  const { slug } = useParams();
  const { data: p, isPending, error } = useProject(slug);
  const visitor = useVisitorReviews(slug, p !== undefined && p.my_role === null);
  const teasers = (visitor.data?.reviews ?? [])
    .filter((r) => r.good_point_teaser !== "")
    .slice(0, 3);

  if (isPending) return <p>読み込んでいます</p>;
  if (error instanceof ApiError && error.status === 404) return <NotFoundPage />;
  if (error || !p) {
    return (
      <p role="alert" className="text-danger">
        作品を読み込めませんでした。時間をおいて開き直してください。
      </p>
    );
  }

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold">{p.title}</h1>
        <p className="text-lg">{p.summary}</p>
        <p className="flex flex-wrap gap-x-3 text-sm text-gray-600">
          <span>
            {originLabels[p.origin.type]}
            {p.origin.label && `（${p.origin.label}）`}
          </span>
          <span>作者：{p.members.map((m) => m.display_name).join("、") || "—"}</span>
          {p.last_activity_at && <span>{relativeTime(p.last_activity_at)}に更新</span>}
          {p.visibility === "private" && <span>非公開</span>}
        </p>
        {p.tags.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label="技術タグ">
            {p.tags.map((t) => (
              <li key={t.slug} className="rounded bg-brand-light px-2 text-sm text-brand-dark">
                {t.name}
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="flex flex-wrap gap-3">
        <a
          href={p.deploy_url}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded bg-brand px-4 py-2 text-white hover:bg-brand-dark"
        >
          作品を開く（新しいタブ）
        </a>
        {p.repo_url && (
          <a
            href={p.repo_url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded border border-brand px-4 py-2 text-brand hover:bg-brand-light"
          >
            GitHubを見る
          </a>
        )}
        {p.my_role && (
          <Link
            to={`/projects/${p.slug}/edit`}
            className="rounded border border-gray-400 px-4 py-2 hover:bg-gray-100"
          >
            作品を編集する
          </Link>
        )}
      </div>

      {p.description && (
        <section className="flex flex-col gap-2">
          <h2 className="text-xl font-bold">説明</h2>
          {/* Markdown の表示は後で入れる。いまはそのまま改行を生かして出す */}
          <p className="whitespace-pre-wrap rounded border border-gray-300 bg-white p-4">
            {p.description}
          </p>
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-bold">レビュー</h2>
        <p>届いたレビュー：{p.review_count}件</p>
        {p.my_role ? (
          <Link to={`/projects/${p.slug}/dashboard`} className="text-brand underline">
            届いたレビューを読む（ダッシュボード）
          </Link>
        ) : (
          <div className="flex flex-col items-start gap-1">
            <div className="flex flex-wrap items-start gap-2">
              {p.widget_connected && <WidgetReviewButton slug={p.slug} />}
              <Link
                to={`/projects/${p.slug}/review`}
                className={
                  p.widget_connected
                    ? "rounded border border-brand px-4 py-2 text-brand hover:bg-brand-light"
                    : "rounded bg-brand px-4 py-2 text-white hover:bg-brand-dark"
                }
              >
                フォームでレビューする
              </Link>
            </div>
            {teasers.length > 0 && (
              <ul className="my-2 flex flex-col gap-1" aria-label="良かったところ（冒頭）">
                {teasers.map((r) => (
                  <li key={r.id} className="rounded bg-gray-100 px-3 py-1 text-sm">
                    良かったところ：{r.good_point_teaser}
                  </li>
                ))}
              </ul>
            )}
            <p className="text-sm text-gray-600">
              作品を使ってみてから書いてください。レビューを書くと、自分の作品に届いたレビューが読めるようになります。
            </p>
          </div>
        )}
      </section>
    </article>
  );
}
