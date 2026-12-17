import { Link, useSearchParams } from "react-router-dom";
import type { OriginType, ProjectSort } from "../../api/types";
import { Button } from "../../components/Button";
import { Dropdown } from "../../components/Dropdown";
import { Icon } from "../../components/Icon";
import { ProjectCard } from "../../components/ProjectCard";
import { useMe } from "../../features/auth/useAuth";
import { useMyUnlockStatus } from "../../features/me/useMe";
import { useProjects, useTags } from "../../features/projects/useProjects";
import { originLabels, sortLabels } from "../../lib/labels";

const SORTS = Object.keys(sortLabels) as ProjectSort[];
const ORIGINS = Object.keys(originLabels) as OriginType[];
const filterButton =
  "inline-flex h-11 items-center gap-2 rounded-[22px] border border-gray-300 bg-white px-3.5 text-sm hover:border-ink sm:h-[41px]";
const option = "flex min-h-11 items-center gap-2 rounded px-2 text-sm hover:bg-gray-100";

/** S-01 トップ（作品一覧） */
export function HomePage() {
  const [params, setParams] = useSearchParams();
  const sortParam = params.get("sort") as ProjectSort | null;
  const sort: ProjectSort = sortParam && SORTS.includes(sortParam) ? sortParam : "new";
  const tags = params.getAll("tag");
  const originParam = params.get("origin") as OriginType | null;
  const origin = originParam && ORIGINS.includes(originParam) ? originParam : null;
  const { data: user, isPending: userPending } = useMe();
  const { data: allTags } = useTags();
  const projects = useProjects({ sort, tags, origin });
  const list = projects.data?.pages.flatMap((p) => p.items);
  const filtered = tags.length > 0 || origin !== null;

  const update = (next: { sort?: ProjectSort; tags?: string[]; origin?: OriginType | null }) => {
    const p = new URLSearchParams();
    p.set("sort", next.sort ?? sort);
    for (const t of next.tags ?? tags) p.append("tag", t);
    const o = next.origin === undefined ? origin : next.origin;
    if (o) p.set("origin", o);
    setParams(p, { replace: true });
  };
  const toggleTag = (slug: string) =>
    update({ tags: tags.includes(slug) ? tags.filter((t) => t !== slug) : [...tags, slug] });

  return (
    <div className="flex flex-col gap-7 sm:pt-[9px]">
      <div className="grid items-end gap-6 lg:min-h-[169px] lg:grid-cols-[1fr_434px]">
        <div className="flex flex-col gap-3 lg:pb-[3px]">
          <h1 className="text-[1.875rem] font-black leading-tight sm:text-hero">
            {["使って、", "伝えて、", "直していく。"].map((t) => (
              <span key={t} className="inline-block">
                {t}
              </span>
            ))}
          </h1>
          <p className="text-gray-700">
            学内で作った作品を持ち寄って、使ってフィードバックを送り合う場所です。
          </p>
        </div>
        {user ? <UnlockNote /> : !userPending && <GuestNote />}
      </div>

      <section aria-label="作品" className="flex flex-col gap-[29px]">
        <div className="flex flex-wrap-reverse items-start justify-between gap-x-6 gap-y-3 border-b border-gray-200">
          <div
            role="group"
            aria-label="並び替え"
            className="-ml-0.5 flex gap-4 overflow-x-auto sm:gap-6"
          >
            {SORTS.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={sort === s}
                onClick={() => update({ sort: s })}
                className="tab"
              >
                {sortLabels[s]}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-[9px] pb-[9px]">
            {allTags && allTags.length > 0 && (
              <Dropdown
                button={
                  <>
                    技術タグ{tags.length > 0 && `（${tags.length}）`}
                    <Icon name="chevronDown" size={13} />
                  </>
                }
                buttonClassName={filterButton}
              >
                <fieldset className="max-h-80 w-56 overflow-y-auto">
                  <legend className="sr-only">技術タグで絞り込む</legend>
                  {allTags.map((t) => (
                    <label key={t.slug} className={option}>
                      <input
                        type="checkbox"
                        className="check"
                        checked={tags.includes(t.slug)}
                        onChange={() => toggleTag(t.slug)}
                      />
                      {t.name}
                    </label>
                  ))}
                </fieldset>
              </Dropdown>
            )}
            <Dropdown
              button={
                <>
                  {origin ? originLabels[origin] : "出どころ"}
                  <Icon name="chevronDown" size={13} />
                </>
              }
              buttonClassName={filterButton}
            >
              <fieldset className="w-48">
                <legend className="sr-only">出どころで絞り込む</legend>
                {[null, ...ORIGINS].map((o) => (
                  <label key={o ?? "all"} className={option}>
                    <input
                      type="radio"
                      name="origin"
                      className="h-4 w-4 accent-ink"
                      checked={origin === o}
                      onChange={() => update({ origin: o })}
                    />
                    {o ? originLabels[o] : "すべて"}
                  </label>
                ))}
              </fieldset>
            </Dropdown>
            {list && !projects.hasNextPage && (
              <span className="ml-1 text-hint text-gray-600">{list.length}件</span>
            )}
          </div>
        </div>

        {projects.isPending && <p>読み込んでいます</p>}
        {projects.isError && (
          <p role="alert" className="text-danger">
            作品を読み込めませんでした。時間をおいて開き直してください。
          </p>
        )}
        {list && list.length === 0 && (
          <div className="flex flex-col items-start gap-4 rounded-lg border border-dashed border-gray-400 p-8">
            <p>
              {filtered
                ? "この条件に合う作品はありません。"
                : "まだ作品がありません。最初の作品を登録しましょう。"}
            </p>
            {filtered ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => update({ tags: [], origin: null })}
              >
                絞り込みを外す
              </Button>
            ) : (
              user && (
                <Link to="/projects/new" className="btn btn-ink px-[21px]">
                  作品を登録する
                </Link>
              )
            )}
          </div>
        )}
        {list && list.length > 0 && (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </ul>
        )}
        {projects.hasNextPage && (
          <Button
            type="button"
            variant="secondary"
            className="self-center"
            disabled={projects.isFetchingNextPage}
            onClick={() => void projects.fetchNextPage()}
          >
            もっと見る
          </Button>
        )}
      </section>
    </div>
  );
}

/** 自分の作品に、まだ読めないレビューがあるときの案内 */
function UnlockNote() {
  const { data } = useMyUnlockStatus();
  const p = data?.find((s) => s.locked_count > 0);
  if (!p) return null;
  return (
    <aside
      aria-label="お知らせ"
      className="flex min-h-[169px] flex-col items-start justify-between gap-3 rounded-lg bg-note-light px-5 py-[18px] lg:pr-10"
    >
      <p className="flex gap-[9px] text-sm leading-6">
        <span className="pt-1">
          <Icon name="lock" />
        </span>
        <span>
          「{p.project_title}」に、まだ読めないレビューが<strong>{p.locked_count}件</strong>
          あります。{p.next_action}
        </span>
      </p>
      <Link to="/?sort=needs_review" className="btn btn-ink px-[21px]">
        レビューを書いて読む
      </Link>
    </aside>
  );
}

/** はじめての人に、しくみを伝える */
function GuestNote() {
  return (
    <aside
      aria-label="しくみ"
      className="flex min-h-[169px] flex-col items-start justify-between gap-3 rounded-lg bg-note-light px-5 py-[18px] lg:pr-10"
    >
      <p className="flex gap-[9px] text-sm leading-6">
        <span className="pt-1">
          <Icon name="note" />
        </span>
        <span>
          ほかの人の作品にレビューを書くと、自分の作品に届いたレビューが読めるようになります。
        </span>
      </p>
      <Link to="/register" className="btn btn-ink px-[21px]">
        登録して始める
      </Link>
    </aside>
  );
}
