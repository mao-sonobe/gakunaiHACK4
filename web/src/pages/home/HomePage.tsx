import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Dropdown } from "../../components/Dropdown";
import { Icon } from "../../components/Icon";
import { ProjectCard } from "../../components/ProjectCard";
import { useMe } from "../../features/auth/useAuth";
import { useProjects, useSearchSuggestions } from "../../features/projects/useProjects";
import type { OriginType } from "../../api/types";
import { originLabels } from "../../lib/labels";
import { pastelFor } from "../../lib/pastel";
import { relativeTime } from "../../lib/time";

const ORIGINS = Object.keys(originLabels) as OriginType[];
const filterButton =
  "inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[22px] border border-gray-300 bg-white px-3.5 text-sm hover:border-ink sm:h-[41px]";
const option = "flex min-h-11 items-center gap-2 rounded px-2 text-sm hover:bg-gray-100";

/** S-01 トップ（作品一覧）。FigmaのA1「作品一覧：3つに分けて、おすすめ順」 */
export function HomePage() {
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const userId = params.get("user") ?? "";
  const originParam = params.get("origin") as OriginType | null;
  const origin = originParam && ORIGINS.includes(originParam) ? originParam : null;
  const { data: me } = useMe();
  const projects = useProjects({ sort: "recommended", q, user: userId, origin });
  const list = projects.data?.pages.flatMap((p) => p.items);
  const filtered = q !== "" || userId !== "" || origin !== null;
  // 選んだ人の名前は、その人の作品のメンバーから取る（URLには名前を入れない）
  const userName = userId
    ? list?.flatMap((p) => p.members).find((m) => m.id === userId)?.display_name
    : undefined;

  // 出どころの絞り込みは、検索やアカウントを選んでも残す。「絞り込みを外す」ですべて外す
  const update = (next: { q?: string; user?: string; origin?: OriginType | null }) => {
    const p = new URLSearchParams();
    if (next.q) p.set("q", next.q);
    if (next.user) p.set("user", next.user);
    if (next.origin) p.set("origin", next.origin);
    setParams(p, { replace: true });
  };

  return (
    <section aria-label="作品" className="flex flex-col gap-[29px] sm:pt-[9px]">
      <h1 className="sr-only">作品の一覧</h1>
      <div className="flex items-end justify-between gap-4 border-b border-gray-200 pb-[9px] sm:pb-0">
        <SearchBox key={q} initial={q} onSubmit={(text) => update({ q: text, origin })} />
        <div className="flex items-center gap-3 pb-[9px]">
          <Dropdown
            align="right"
            button={
              <>
                絞り込み
                {/* スマートフォンでは幅が足りないので、選んだものは下の行にだけ出す */}
                {origin && <span className="hidden sm:inline">（{originLabels[origin]}）</span>}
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
                    onChange={() => update({ q, user: userId, origin: o })}
                  />
                  {o ? originLabels[o] : "すべて"}
                </label>
              ))}
            </fieldset>
          </Dropdown>
          {list && !projects.hasNextPage && (
            <span className="hidden whitespace-nowrap text-sm text-gray-600 sm:inline">
              {list.length}件
            </span>
          )}
        </div>
      </div>

      {filtered ? (
        <div className="-mt-2 flex flex-wrap items-center gap-3 text-sm">
          <span className="font-bold">
            {`${[
              origin && originLabels[origin],
              userId && `${userName ?? "選んだ人"}さん`,
              q && `「${q}」を含む`,
            ]
              .filter(Boolean)
              .join("、")}${q ? "" : "の"}作品`}
          </span>
          <button type="button" className="link min-h-11" onClick={() => update({})}>
            絞り込みを外す
          </button>
        </div>
      ) : (
        <p className="-mt-2 text-sm text-gray-600">
          まだレビューが届いていない作品と、レビューをもとに直している作品を先に出しています。
        </p>
      )}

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
            <Button type="button" variant="secondary" onClick={() => update({})}>
              絞り込みを外す
            </Button>
          ) : (
            me && (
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
      {me && <AddProjectButton />}
    </section>
  );
}

/**
 * 右下に固定した＋ボタン。押すと作品の登録（S-06）へ。
 * 開いた窓やメニューの上に出ないよう、重なりはいちばん下（z-10）にする。
 * ヘッダーのメニューと通知（z-20）、AIとつなぐ窓（z-30）、おまかせで選ぶの半分の画面（z-40）の下に隠れる
 */
function AddProjectButton() {
  return (
    <>
      {/* 一覧のいちばん下のカードがボタンに隠れないよう、ボタンのぶんの余白を取る */}
      <div aria-hidden="true" className="h-16" />
      <Link
        to="/projects/new"
        aria-label="作品を登録"
        title="作品を登録"
        className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-10 flex size-14 items-center justify-center rounded-full bg-ink text-white shadow-lg hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink md:bottom-8 md:right-8"
      >
        <Icon name="plus" size={26} />
      </Link>
    </>
  );
}

/** 作品の名前やアカウントで探す。打つと、アカウントと作品の候補を下に出す（FigmaのA1「アカウントを探している」） */
function SearchBox({ initial, onSubmit }: { initial: string; onSubmit: (q: string) => void }) {
  const [text, setText] = useState(initial);
  const [open, setOpen] = useState(false);
  const typed = useDebounced(text.trim(), 250);
  const { accounts, projects } = useSearchSuggestions(open ? typed : "");
  const [, setParams] = useSearchParams();
  const navigate = useNavigate();
  const root = useRef<HTMLFormElement>(null);
  const listId = useId();
  const showList = open && typed !== "" && (accounts.length > 0 || projects.length > 0);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setOpen(false);
    onSubmit(text.trim());
  };
  const option = "flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left hover:bg-gray-100";

  return (
    <form
      ref={root}
      role="search"
      onSubmit={submit}
      className="relative w-full sm:w-[420px]"
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label className="flex h-[46px] items-center gap-2.5 rounded-[23px] border border-gray-300 bg-white px-4 focus-within:border-[1.5px] focus-within:border-brand">
        <span className="text-gray-600">
          <Icon name="search" size={18} />
        </span>
        <span className="sr-only">作品の名前やアカウントで探す</span>
        <input
          type="search"
          aria-expanded={showList}
          aria-controls={listId}
          value={text}
          placeholder="作品の名前やアカウントで探す"
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-gray-500 focus-visible:outline-none"
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
      </label>
      <div
        id={listId}
        hidden={!showList}
        className="absolute left-0 right-0 top-full z-20 mt-1.5 flex-col [&:not([hidden])]:flex gap-0.5 overflow-hidden rounded-[14px] border border-gray-300 bg-white py-2 shadow-[0_8px_24px_rgba(0,0,0,0.14)]"
      >
        {accounts.length > 0 && (
          <>
            <p className="px-4 pb-1 pt-1.5 text-xs font-bold text-gray-600">アカウント</p>
            {accounts.map((a) => (
              <button
                key={a.id}
                type="button"
                className={option}
                onClick={() => {
                  setOpen(false);
                  setText("");
                  setParams({ user: a.id }, { replace: true });
                }}
              >
                <Avatar name={a.display_name} size="lg" />
                <span className="flex flex-col leading-normal">
                  <span className="text-sm font-bold">{a.display_name}</span>
                  <span className="text-xs text-gray-600">作品{a.project_count}件</span>
                </span>
              </button>
            ))}
          </>
        )}
        {projects.length > 0 && (
          <>
            <p className="px-4 pb-1 pt-1.5 text-xs font-bold text-gray-600">作品</p>
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className={option}
                onClick={() => navigate(`/projects/${p.slug}`)}
              >
                <span
                  aria-hidden="true"
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[15px] font-bold ${pastelFor(p.slug)}`}
                >
                  {[...p.title][0]}
                </span>
                <span className="flex flex-col leading-normal">
                  <span className="text-sm font-bold">{p.title}</span>
                  <span className="text-xs text-gray-600">
                    {[
                      p.members[0]?.display_name,
                      p.last_activity_at && `${relativeTime(p.last_activity_at)}に更新`,
                    ]
                      .filter(Boolean)
                      .join("・")}
                  </span>
                </span>
              </button>
            ))}
          </>
        )}
      </div>
    </form>
  );
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
