import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams, type To } from "react-router-dom";
import type { ProjectSummary } from "../../api/types";
import { Icon } from "../../components/Icon";
import { Thumbnail } from "../../components/Thumbnail";
import { pastelFor } from "../../lib/pastel";
import { useMe } from "../auth/useAuth";
import { canTry } from "../overlay/frame";
import { useReviewLauncher } from "../overlay/launch";
import { useProjects, useSupportedProjects } from "../projects/useProjects";

/** 「レビューを書く」で開く印。どの画面でも、今の画面の上に開く（戻るで閉じる） */
export const PICK_PARAM = "pick";

/** 今の画面のまま、おまかせの半分の画面を開くリンク先 */
export function usePickTo(): To {
  const location = useLocation();
  const p = new URLSearchParams(location.search);
  p.set(PICK_PARAM, "1");
  return { pathname: location.pathname, search: `?${p.toString()}` };
}

const reasonTexts = {
  no_reviews: "まだレビューが届いていない作品です",
  improving: "レビューをもとに直している作品です",
} as const;

/**
 * おまかせで選んだ作品を、下から出る半分の画面で見せる（docs/05_screens.md の S-01「おまかせで選ぶ」、
 * FigmaのA1「レビューする作品をおまかせで選んだ（案・ボタンを両端に）」）
 */
export function PickSheet() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: me, isPending: mePending } = useMe();
  const projects = useProjects({ sort: "recommended" });
  const supported = useSupportedProjects(Boolean(me));
  const [index, setIndex] = useState(0);

  const close = () => {
    const p = new URLSearchParams(params);
    p.delete(PICK_PARAM);
    setParams(p, { replace: true });
  };

  // ログインしていなければ、ログインのあとに同じ画面へ戻って開き直す
  useEffect(() => {
    if (!mePending && !me) {
      navigate("/login", { replace: true, state: { from: location.pathname + location.search } });
    }
  }, [me, mePending, navigate, location]);

  // 自分の作品とレビューを送った作品は除く
  const candidates = useMemo(() => {
    if (!me || !projects.data || !supported.data) return null;
    const done = new Set(supported.data.map((p) => p.id));
    return projects.data.pages
      .flatMap((p) => p.items)
      .filter((p) => !done.has(p.id) && !p.members.some((m) => m.id === me.id));
  }, [me, projects.data, supported.data]);

  if (!me) return null;
  const project =
    candidates && candidates.length > 0 ? candidates[index % candidates.length] : null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end"
      onKeyDown={(e) => e.key === "Escape" && close()}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="absolute inset-0 cursor-default bg-black/45"
        onClick={close}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pick-title"
        className="relative w-full overflow-hidden rounded-t-[24px] shadow-[0_-8px_16px_rgba(0,0,0,0.2)]"
      >
        {project ? (
          <PickCard
            key={project.id}
            project={project}
            canSwap={(candidates?.length ?? 0) > 1}
            onSwap={() => setIndex((i) => i + 1)}
            onClose={close}
          />
        ) : (
          <div className="relative flex h-[260px] flex-col items-start justify-end gap-3 bg-white px-6 pb-8 sm:px-14">
            <CloseButton onClose={close} />
            <h2 id="pick-title" className="text-xl font-black">
              {candidates ? "いまレビューできる作品はありません" : "作品を選んでいます"}
            </h2>
            {candidates && (
              <p className="text-gray-700">新しい作品が登録されたら、またここから選べます。</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <button
      ref={ref}
      type="button"
      aria-label="閉じる"
      onClick={onClose}
      className="absolute right-4 top-4 z-10 flex size-11 items-center justify-center rounded-full bg-white/90 text-ink hover:bg-white sm:right-6 sm:top-6"
    >
      <Icon name="close" size={18} />
    </button>
  );
}

function PickCard({
  project,
  canSwap,
  onSwap,
  onClose,
}: {
  project: ProjectSummary;
  canSwap: boolean;
  onSwap: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { start, prefetch } = useReviewLauncher(project);
  // 出したときに1回だけ、枠に出せるかを先に調べておく（作品ごとにkeyで作り直す）
  const firstPrefetch = useRef(prefetch);
  useEffect(() => firstPrefetch.current(), []);
  const author = project.members[0]?.display_name;

  const review = () => {
    // 作品の上で書けるなら、そのまま始める。始められない作品は、作品のページへ
    if (canTry(project.deploy_url)) void start();
    else navigate(`/projects/${project.slug}`);
  };

  return (
    <div className={`relative h-[min(600px,80vh)] sm:h-[520px] ${pastelFor(project.slug)}`}>
      <Thumbnail
        slug={project.slug}
        url={project.thumbnail_url}
        kind="large"
        className="absolute inset-x-0 top-0 h-[75%] w-full"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent from-25% via-black/60 via-[62%] to-black/85" />
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-3 h-[5px] w-12 -translate-x-1/2 rounded-full bg-white/85"
      />
      <CloseButton onClose={onClose} />
      <div className="absolute inset-x-5 bottom-8 flex flex-col items-start gap-3 text-white sm:inset-x-14 sm:bottom-10">
        {project.reason && (
          <span className="rounded-md bg-white/20 px-2.5 py-1 text-[13px] font-bold">
            {reasonTexts[project.reason]}
          </span>
        )}
        <p className="text-[15px] font-bold text-white/85">この作品をレビューしませんか？</p>
        <h2 id="pick-title" className="text-[28px] font-black leading-tight sm:text-[36px]">
          {project.title}
        </h2>
        <p className="max-w-[620px] leading-relaxed text-white/90">{project.summary}</p>
        {author && <p className="text-sm text-white/75">つくった人：{author}</p>}
        <div className="mt-2 flex w-full items-center justify-between gap-3">
          {canSwap ? (
            <button
              type="button"
              onClick={onSwap}
              className="flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-white/70 bg-white/15 px-[22px] py-[11px] font-bold hover:bg-white/25"
            >
              <Icon name="shuffle" size={18} />
              ほかの作品にする
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={review}
            className="flex min-h-11 items-center rounded-full bg-white px-[22px] py-[11px] font-bold text-ink hover:bg-gray-100"
          >
            レビューする
          </button>
        </div>
      </div>
    </div>
  );
}
