import { Link, useSearchParams } from "react-router-dom";
import type { ProjectSort } from "../../api/types";
import { ProjectCard } from "../../components/ProjectCard";
import { useMe } from "../../features/auth/useAuth";
import { useProjects, useTags } from "../../features/projects/useProjects";
import { sortLabels } from "../../lib/labels";

const SORTS = Object.keys(sortLabels) as ProjectSort[];

/** S-01 トップ（作品一覧） */
export function HomePage() {
  const [params, setParams] = useSearchParams();
  const sortParam = params.get("sort") as ProjectSort | null;
  const sort: ProjectSort = sortParam && SORTS.includes(sortParam) ? sortParam : "new";
  const tags = params.getAll("tag");
  const { data: user } = useMe();
  const { data: allTags } = useTags();
  const projects = useProjects({ sort, tags });

  const update = (next: { sort?: ProjectSort; tags?: string[] }) => {
    const p = new URLSearchParams();
    p.set("sort", next.sort ?? sort);
    for (const t of next.tags ?? tags) p.append("tag", t);
    setParams(p, { replace: true });
  };
  const toggleTag = (slug: string) =>
    update({ tags: tags.includes(slug) ? tags.filter((t) => t !== slug) : [...tags, slug] });

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">作品一覧</h1>
          <p>学内で作った作品を持ち寄って、使ってフィードバックを送り合う場所です。</p>
        </div>
        {user && (
          <Link
            to="/projects/new"
            className="rounded border border-brand px-4 py-2 text-brand hover:bg-brand-light"
          >
            作品を登録する
          </Link>
        )}
      </div>

      <div role="group" aria-label="並び替え" className="flex flex-wrap gap-2">
        {SORTS.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={sort === s}
            onClick={() => update({ sort: s })}
            className={`rounded-full border px-3 py-1 ${
              sort === s ? "border-brand bg-brand text-white" : "border-gray-400 bg-white"
            }`}
          >
            {sortLabels[s]}
          </button>
        ))}
      </div>

      {allTags && allTags.length > 0 && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 text-sm text-gray-700">技術タグで絞り込む</legend>
          {allTags.map((t) => (
            <label
              key={t.slug}
              className="flex items-center gap-1 rounded border border-gray-300 bg-white px-2 py-1 text-sm"
            >
              <input
                type="checkbox"
                checked={tags.includes(t.slug)}
                onChange={() => toggleTag(t.slug)}
              />
              {t.name}
            </label>
          ))}
        </fieldset>
      )}

      {projects.isPending && <p>読み込んでいます</p>}
      {projects.isError && (
        <p role="alert" className="text-danger">
          作品を読み込めませんでした。時間をおいて開き直してください。
        </p>
      )}
      {projects.data && projects.data.length === 0 && (
        <div className="flex flex-col items-start gap-2 rounded border border-dashed border-gray-400 p-6">
          <p>
            {tags.length > 0
              ? "この条件に合う作品はありません。"
              : "まだ作品がありません。最初の作品を登録しましょう。"}
          </p>
          {user && tags.length === 0 && (
            <Link to="/projects/new" className="text-brand underline">
              作品を登録する
            </Link>
          )}
        </div>
      )}
      {projects.data && projects.data.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.data.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </ul>
      )}
    </section>
  );
}
