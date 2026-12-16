import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { ProjectDetail } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { Thumbnail } from "../../components/Thumbnail";
import { useMe } from "../../features/auth/useAuth";
import { UpdateTimeline } from "../../features/improve/UpdateTimeline";
import { useProject } from "../../features/projects/useProjects";
import { useStartWidgetReview, useVisitorReviews } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";
import { originLabels } from "../../lib/labels";
import { relativeTime } from "../../lib/time";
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
    <article className="flex flex-col gap-4">
      <Link to="/" className="flex min-h-11 items-center gap-1 self-start text-sm text-brand">
        <Icon name="chevronLeft" size={14} />
        作品一覧
      </Link>
      {/* 読み上げとスマートフォンでは、作品名とボタンを先に出す */}
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr]">
        <div className="flex flex-col gap-5 lg:col-start-2">
          <Summary project={p} />
          {p.my_role ? <OwnerActions project={p} /> : <ReviewActions project={p} />}
        </div>

        <div className="flex min-w-0 flex-col gap-10 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Thumbnail
            slug={p.slug}
            url={p.thumbnail_url}
            className="aspect-video w-full rounded-lg"
          />
          {p.description && (
            <section className="flex flex-col gap-3">
              <h2 className="text-xl font-bold">説明</h2>
              {/* Markdown の表示は後で入れる。いまはそのまま改行を生かして出す */}
              <p className="whitespace-pre-wrap break-words">{p.description}</p>
            </section>
          )}
          <UpdateTimeline slug={p.slug} />
        </div>

        <Voices project={p} />
      </div>
    </article>
  );
}

function Summary({ project: p }: { project: ProjectDetail }) {
  return (
    <header className="flex flex-col gap-3">
      <p className="flex flex-wrap gap-2">
        <span className="rounded-full bg-ink px-3 py-1 text-xs font-bold text-white">
          {p.origin.label || originLabels[p.origin.type]}
        </span>
        {p.visibility === "private" && (
          <span className="rounded-full border border-ink px-3 py-1 text-xs font-bold">非公開</span>
        )}
      </p>
      <h1 className="text-2xl font-extrabold">{p.title}</h1>
      <p className="text-gray-700">{p.summary}</p>
      {p.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="技術タグ">
          {p.tags.map((t) => (
            <li key={t.slug} className="pill">
              {t.name}
            </li>
          ))}
        </ul>
      )}
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-gray-600">
        {p.members.length > 0 && (
          <>
            <span className="flex -space-x-2">
              {p.members.map((m) => (
                <Avatar key={m.id} name={m.display_name} />
              ))}
            </span>
            <span>
              <span className="sr-only">作者：</span>
              {p.members.map((m) => m.display_name).join("、")}
            </span>
          </>
        )}
        {p.last_activity_at && <span>{relativeTime(p.last_activity_at)}に更新</span>}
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
    <div className="card flex flex-col gap-3 p-5">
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
  const { data: user } = useMe();
  const navigate = useNavigate();
  const start = useStartWidgetReview(p.slug);
  const form = (
    <Link
      to={`/projects/${p.slug}/review`}
      className={`btn ${p.widget_connected ? "btn-outline" : "btn-brand"}`}
    >
      フォームでレビューする
    </Link>
  );

  const onStart = async () => {
    if (!user) {
      navigate("/login", { state: { from: `/projects/${p.slug}` } });
      return;
    }
    // 押した直後に開かないと、ブラウザに止められる。URLはあとから入れる
    const tab = window.open("", "_blank");
    if (tab) tab.opener = null;
    try {
      const { open_url } = await start.mutateAsync();
      if (tab) tab.location.replace(open_url);
      else window.location.assign(open_url);
    } catch {
      tab?.close();
    }
  };

  if (!p.widget_connected) {
    return (
      <div className="card flex flex-col gap-3 p-5">
        <ProjectLinks project={p} main />
        {form}
        <p className="text-sm text-gray-600">
          作品を使ってみてから書いてください。レビューを書くと、自分の作品に届いたレビューが読めるようになります。
        </p>
      </div>
    );
  }
  return (
    <div className="card flex flex-col gap-3 p-5">
      <Button type="button" onClick={() => void onStart()} disabled={start.isPending}>
        <Icon name="pin" />
        使ってレビューする
      </Button>
      <p className="text-sm text-gray-600">
        作品が新しいタブで開きます。使いながら、気になった場所に付箋を貼れます。
      </p>
      <FormAlert message={formMessage(start.error)} />
      {start.data && (
        <p role="status" className="note text-sm">
          作品を開きました。付箋を貼ったら、
          <Link to={`/reviews/${start.data.review_id}/edit`} className="link">
            レビューを仕上げる
          </Link>
        </p>
      )}
      {form}
      <div className="flex flex-wrap gap-x-5">
        <ProjectLinks project={p} />
      </div>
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
    <section className="flex flex-col gap-3 lg:col-start-2">
      <h2 className="text-xl font-bold">
        レビュー
        <span className="ml-2 text-sm font-normal text-gray-600">{p.review_count}件</span>
      </h2>
      {teasers.length > 0 && (
        <>
          <p className="text-sm text-gray-600">良かったところから抜粋しています。</p>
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
        <p className="text-sm text-gray-600">
          {p.my_role
            ? "まだ届いていません。作品のページを共有して、使ってもらいましょう。"
            : "まだありません。最初の1件を書いてみませんか。"}
        </p>
      )}
    </section>
  );
}
