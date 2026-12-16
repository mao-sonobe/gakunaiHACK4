import { Link } from "react-router-dom";
import { useMyReviews, useMyUnlockStatus } from "../../features/me/useMe";
import { authorStatusLabels } from "../../features/reviews/ReviewCard";
import { relativeTime } from "../../lib/time";
import { LoginMethods } from "./LoginMethods";
import { McpSection } from "./McpSection";

/** S-12 マイページ。プロフィールの編集は、サーバーの PATCH /me が受け付けるようになったら足す */
export function MyPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-bold">マイページ</h1>
      <MyProjects />
      <MyReviews />
      <McpSection />
      <LoginMethods />
    </div>
  );
}

function MyProjects() {
  const { data, isPending, error } = useMyUnlockStatus();
  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-projects">
      <h2 id="my-projects" className="text-xl font-bold">
        自分の作品
      </h2>
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error ? (
        <p className="text-danger">作品を読み込めませんでした。</p>
      ) : data.length === 0 ? (
        <p>
          まだ作品がありません。
          <Link to="/projects/new" className="text-brand underline">
            作品を登録する
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((p) => (
            <li
              key={p.project_slug}
              className="flex flex-col gap-1 rounded border border-gray-300 bg-white p-3"
            >
              <Link
                to={`/projects/${p.project_slug}/dashboard`}
                className="font-bold text-brand underline"
              >
                {p.project_title}
              </Link>
              {p.locked_count > 0 ? (
                <span className="text-sm">
                  まだ読めないレビュー{p.locked_count}件。{p.next_action}
                </span>
              ) : (
                <span className="text-sm text-gray-600">届いたレビューはすべて読めます</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MyReviews() {
  const { data, isPending, error } = useMyReviews();
  const stats = data?.stats;
  return (
    <section className="flex flex-col gap-3" aria-labelledby="my-reviews">
      <h2 id="my-reviews" className="text-xl font-bold">
        自分が書いたレビュー
      </h2>
      {stats && stats.written > 0 && (
        <p className="rounded bg-brand-light p-3">
          書いたレビュー{stats.written}件・役に立った{stats.helpful}件・あなたのレビューで直った作品
          {stats.improved_projects}件
        </p>
      )}
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error ? (
        <p className="text-danger">レビューを読み込めませんでした。</p>
      ) : data.reviews.length === 0 ? (
        <p>
          まだレビューを書いていません。
          <Link to="/?sort=needs_review" className="text-brand underline">
            レビューを待っている作品を見る
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.reviews.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-gray-300 bg-white p-3"
            >
              <Link to={`/reviews/${r.id}/edit`} className="font-bold text-brand underline">
                {r.project.title}
              </Link>
              <span className="text-sm text-gray-600">
                {r.status === "draft"
                  ? "下書き"
                  : r.submitted_at
                    ? relativeTime(r.submitted_at)
                    : ""}
              </span>
              {r.status === "submitted" && (
                <span className="text-sm">作者の対応：{authorStatusLabels[r.author_status]}</span>
              )}
              {r.helpful_count > 0 && <span className="text-sm">👍 役に立った</span>}
              {r.led_to_update && <span className="text-sm">🔧 更新につながった</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
