import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Thumbnail } from "../../components/Thumbnail";
import { usePickTo } from "../../features/home/PickSheet";
import { useMyReviews, useMyUnlockStatus } from "../../features/me/useMe";
import { authorStatusLabels } from "../../features/reviews/ReviewCard";
import { relativeTime } from "../../lib/time";
import { AffiliationSection } from "./AffiliationSection";
import { LoginMethods } from "./LoginMethods";
import { TeamSection } from "./TeamSection";

/** S-12 マイページ。プロフィールの編集は、サーバーの PATCH /me が受け付けるようになったら足す */
export function MyPage() {
  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-2xl font-black">マイページ</h1>
        <Link to="/account" className="link">
          アカウント情報
        </Link>
      </div>
      <AffiliationSection />
      <MyProjects />
      <MyReviews />
      <LoginMethods />
    </div>
  );
}

function MyProjects() {
  const { data, isPending, error } = useMyUnlockStatus();
  // チームを開いている作品。開けるのは1つずつ
  const [teamSlug, setTeamSlug] = useState<string | null>(null);
  const teamProject = data?.find((p) => p.project_slug === teamSlug) ?? null;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="my-projects">
      <h2 id="my-projects" className="text-xl font-black">
        自分の作品
      </h2>
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error ? (
        <p className="text-danger">作品を読み込めませんでした。</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p) => (
            <li
              key={p.project_slug}
              className="card relative flex flex-col overflow-hidden focus-within:border-ink hover:border-ink"
            >
              <Thumbnail slug={p.project_slug} url={null} className="aspect-[4/1] w-full" />
              <div className="flex flex-col gap-2 p-5">
                <Link
                  to={`/projects/${p.project_slug}/dashboard`}
                  className="text-lg font-bold after:absolute after:inset-0"
                >
                  {p.project_title}
                </Link>
                {p.locked_count > 0 ? (
                  <span className="note flex gap-2 text-sm">
                    <span className="pt-1">
                      <Icon name="lock" size={16} />
                    </span>
                    <span>
                      まだ読めないレビュー{p.locked_count}件。{p.next_action}
                    </span>
                  </span>
                ) : (
                  <span className="text-hint text-gray-600">届いたレビューはすべて読めます</span>
                )}
                {/* カード全体がダッシュボードへのリンクなので、ボタンはその上に重ねる */}
                <button
                  type="button"
                  className="btn btn-outline relative z-10 mt-1 min-h-11 self-start px-4 text-sm"
                  aria-expanded={teamSlug === p.project_slug}
                  aria-controls="team-panel"
                  onClick={() => setTeamSlug(teamSlug === p.project_slug ? null : p.project_slug)}
                >
                  チーム
                </button>
              </div>
            </li>
          ))}
          <li className="flex">
            <AddProjectCard first={data.length === 0} />
          </li>
        </ul>
      )}
      {teamProject && (
        <section
          id="team-panel"
          aria-labelledby="team-heading"
          className="card flex flex-col gap-4 p-5 sm:p-6"
        >
          <div className="flex items-center gap-3">
            <h3 id="team-heading" className="text-lg font-black">
              {teamProject.project_title}のチーム
            </h3>
            <button
              type="button"
              className="btn btn-outline ml-auto min-h-11 shrink-0 whitespace-nowrap px-4 text-sm"
              onClick={() => setTeamSlug(null)}
            >
              閉じる
            </button>
          </div>
          <TeamSection
            key={teamProject.project_slug}
            slug={teamProject.project_slug}
            onLeft={() => setTeamSlug(null)}
          />
        </section>
      )}
    </section>
  );
}

/** 作品の並びの最後に置く、点線の枠の「作品を追加」。押すと作品の登録（S-06）へ進む */
function AddProjectCard({ first }: { first: boolean }) {
  return (
    <Link
      to="/projects/new"
      className="flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-gray-400 p-5 text-center text-gray-700 hover:border-ink hover:text-ink focus-visible:border-ink"
    >
      <Icon name="plus" size={28} />
      <span className="font-bold">作品を追加</span>
      {first && <span className="text-hint text-gray-600">まだ作品がありません</span>}
    </Link>
  );
}

function MyReviews() {
  const pickTo = usePickTo();
  const { data, isPending, error } = useMyReviews();
  const stats = data?.stats;
  return (
    <section className="flex flex-col gap-4" aria-labelledby="my-reviews">
      <h2 id="my-reviews" className="text-xl font-black">
        自分が書いたレビュー
      </h2>
      {stats && stats.written > 0 && (
        <dl className="grid gap-3 sm:grid-cols-3">
          {[
            ["書いたレビュー", stats.written],
            ["役に立った", stats.helpful],
            ["あなたのレビューで直った作品", stats.improved_projects],
          ].map(([label, n]) => (
            <div
              key={label}
              className="card flex flex-row-reverse items-baseline justify-end gap-3 p-4"
            >
              <dt className="text-hint text-gray-600">{label}</dt>
              <dd>
                <span className="text-2xl font-black">{n}</span>件
              </dd>
            </div>
          ))}
        </dl>
      )}
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error ? (
        <p className="text-danger">レビューを読み込めませんでした。</p>
      ) : data.reviews.length === 0 ? (
        <p>
          まだレビューを書いていません。
          <Link to={pickTo} className="link">
            レビューする作品を選ぶ
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.reviews.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 card p-4">
              <Link to={`/reviews/${r.id}/edit`} className="font-bold link">
                {r.project.title}
              </Link>
              <span className="text-hint text-gray-600">
                {r.status === "draft"
                  ? "下書き"
                  : r.submitted_at
                    ? relativeTime(r.submitted_at)
                    : ""}
              </span>
              {r.status === "submitted" && (
                <span className="text-sm">作者の対応：{authorStatusLabels[r.author_status]}</span>
              )}
              {r.helpful_count > 0 && <span className="pill">役に立った</span>}
              {r.led_to_update && (
                <span className="pill bg-note-light text-ink">更新につながった</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
