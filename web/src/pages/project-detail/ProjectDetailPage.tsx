import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { ProjectDetail } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { Thumbnail } from "../../components/Thumbnail";
import { UpdateTimeline } from "../../features/improve/UpdateTimeline";
import { useProject } from "../../features/projects/useProjects";
import { useVisitorReviews } from "../../features/reviews/useReviews";
import { frameUrl } from "../../features/overlay/frame";
import { WidgetReviewButton } from "../../features/widget/WidgetReviewButton";
import { originLabels } from "../../lib/labels";
import { NotFoundPage } from "../not-found/NotFoundPage";

/** S-02 作品詳細 */
export function ProjectDetailPage() {
  const { slug } = useParams();
  const { data: p, isPending, error } = useProject(slug);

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
    <article className="flex flex-col">
      <Link
        to="/"
        className="-mt-4 mb-2.5 flex min-h-11 items-center gap-px self-start text-sm text-link hover:underline"
      >
        <Icon name="chevronLeft" size={9} />
        作品一覧
      </Link>
      {/* 読み上げとスマートフォンでは、作品名とボタンを先に出す */}
      <div className="grid gap-x-[41px] gap-y-6 lg:grid-cols-[minmax(0,1fr)_351px] lg:pr-px lg:grid-rows-[auto_1fr]">
        <div className="flex flex-col gap-5 lg:col-start-2">
          <Summary project={p} />
          {p.my_role ? <OwnerActions project={p} /> : <ReviewActions project={p} />}
        </div>

        <div className="flex min-w-0 flex-col gap-9 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Thumbnail
            slug={p.slug}
            url={p.thumbnail_url}
            kind="large"
            className="aspect-[765/430] w-full rounded-xl"
          />
          {p.description && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-black">説明</h2>
              {/* Markdown の表示は後で入れる。いまはそのまま改行を生かして出す */}
              <p className="whitespace-pre-wrap break-words">{p.description}</p>
            </section>
          )}
          <UpdateTimeline slug={p.slug} />
        </div>

        <div className="flex flex-col gap-6 lg:col-start-2">
          <Voices project={p} />
          {!p.my_role && (p.widget_connected || frameUrl(p.deploy_url)) && (
            <div className="flex flex-wrap gap-x-5">
              <ProjectLinks project={p} />
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function Summary({ project: p }: { project: ProjectDetail }) {
  return (
    <header className="flex flex-col">
      <p className="flex flex-wrap gap-2">
        <span className="inline-flex h-7 items-center rounded-full bg-ink px-[9px] text-xs font-bold text-white">
          {p.origin.label || originLabels[p.origin.type]}
        </span>
        {p.visibility === "private" && (
          <span className="inline-flex h-7 items-center rounded-full border border-ink px-[9px] text-xs font-bold">
            非公開
          </span>
        )}
      </p>
      <h1 className="mt-[9px] text-2xl font-black">{p.title}</h1>
      <p className="mt-2.5 text-md text-gray-700">{p.summary}</p>
      {p.tags.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="技術タグ">
          {p.tags.map((t) => (
            <li key={t.slug} className="pill">
              {t.name}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-[11px] flex flex-wrap items-center gap-x-[11px] text-hint text-gray-600">
        {p.members.length > 0 && (
          <>
            <span className="flex -space-x-2">
              {p.members.map((m) => (
                <Avatar key={m.id} name={m.display_name} ring />
              ))}
            </span>
            <span>
              <span className="sr-only">作者：</span>
              {p.members.map((m) => m.display_name).join("、")}
            </span>
          </>
        )}
      </p>
    </header>
  );
}

function ProjectLinks({ project: p, main }: { project: ProjectDetail; main?: boolean }) {
  return (
    <>
      <a
        href={p.deploy_url}
        target="_blank"
        rel="noopener noreferrer"
        className={main ? "btn btn-outline" : "link flex min-h-11 items-center gap-1 text-sm"}
      >
        作品を開く（新しいタブ）
        <Icon name="external" size={14} />
      </a>
      {p.repo_url && (
        <a
          href={p.repo_url}
          target="_blank"
          rel="noopener noreferrer"
          className="link flex min-h-11 items-center gap-1 text-sm"
        >
          GitHubを見る
          <Icon name="external" size={14} />
        </a>
      )}
    </>
  );
}

function OwnerActions({ project: p }: { project: ProjectDetail }) {
  return (
    <div className="card flex flex-col gap-2.5 p-[19px]">
      <Link to={`/projects/${p.slug}/dashboard`} className="btn btn-ink">
        ダッシュボードへ
      </Link>
      <Link to={`/projects/${p.slug}/edit`} className="btn btn-outline">
        作品を編集する
      </Link>
      <div className="flex flex-wrap gap-x-5">
        <ProjectLinks project={p} />
      </div>
    </div>
  );
}

function ReviewActions({ project: p }: { project: ProjectDetail }) {
  const form = (
    <Link
      to={`/projects/${p.slug}/review`}
      className={`btn min-h-[50px] ${p.widget_connected ? "btn-outline" : "btn-brand"}`}
    >
      フォームでレビューする
    </Link>
  );

  // ウィジェットのない作品は、枠の中に出して上から付箋を貼ってもらう
  if (!p.widget_connected && frameUrl(p.deploy_url)) {
    return (
      <div className="card flex flex-col gap-2.5 p-[19px]">
        <Link to={`/projects/${p.slug}/try`} className="btn btn-brand min-h-[49px] text-base">
          <Icon name="pin" />
          使ってレビューする
        </Link>
        <p className="text-hint text-gray-600">
          作品が画面いっぱいに開きます。使いながら、気になった場所に付箋を貼れます。
        </p>
        <Link to={`/projects/${p.slug}/review`} className="btn btn-outline min-h-[50px]">
          フォームでレビューする
        </Link>
      </div>
    );
  }
  if (!p.widget_connected) {
    return (
      <div className="card flex flex-col gap-2.5 p-[19px]">
        <ProjectLinks project={p} main />
        {form}
        <p className="text-hint text-gray-600">
          作品を使ってみてから書いてください。レビューを書くと、自分の作品に届いたレビューが読めるようになります。
        </p>
      </div>
    );
  }
  return (
    <div className="card flex flex-col gap-2.5 p-[19px]">
      <WidgetReviewButton slug={p.slug} />
      <p className="text-hint text-gray-600">
        作品が新しいタブで開きます。使いながら、気になった場所に付箋を貼れます。
      </p>
      {form}
    </div>
  );
}

/** レビューの件数と、良かったところの抜粋 */
function Voices({ project: p }: { project: ProjectDetail }) {
  const visitor = useVisitorReviews(p.slug, p.my_role === null);
  const teasers = (visitor.data?.reviews ?? [])
    .filter((r) => r.good_point_teaser !== "")
    .slice(0, 3);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-xl font-black">
        レビュー
        <span className="ml-2 text-sm font-normal text-gray-600">{p.review_count}件</span>
      </h2>
      {teasers.length > 0 && (
        <>
          <p className="text-hint text-gray-600">良かったところから抜粋しています。</p>
          <ul className="flex flex-col gap-2.5" aria-label="良かったところ（冒頭）">
            {teasers.map((r) => (
              <li key={r.id} className="note text-sm">
                {r.good_point_teaser}
              </li>
            ))}
          </ul>
        </>
      )}
      {p.review_count === 0 && (
        <p className="text-hint text-gray-600">
          {p.my_role
            ? "まだ届いていません。作品のページを共有して、使ってもらいましょう。"
            : "まだありません。最初の1件を書いてみませんか。"}
        </p>
      )}
    </section>
  );
}
