import { Link } from "react-router-dom";
import type { ProjectSummary } from "../api/types";
import { relativeTime } from "../lib/time";
import { Thumbnail } from "./Thumbnail";

/** 作品カード（docs/05_screens.md の S-01）。カードのどこを押しても作品へ移る */
export function ProjectCard({ project }: { project: ProjectSummary }) {
  const few = project.review_count <= 1;
  return (
    <li className="card relative flex flex-col overflow-hidden transition-colors focus-within:border-ink hover:border-ink">
      <Thumbnail
        slug={project.slug}
        url={project.thumbnail_url}
        pins={project.widget_connected ? project.review_count : 0}
        className="aspect-[368/145] w-full"
      />
      <div className="flex flex-1 flex-col px-[18px] pb-[21px] pt-[15px]">
        <h2 className="text-card font-black">
          <Link to={`/projects/${project.slug}`} className="after:absolute after:inset-0">
            {project.title}
          </Link>
        </h2>
        <p className="mt-1.5 line-clamp-2 min-h-[46px] text-sm text-gray-700">{project.summary}</p>
        {project.tags.length > 0 && (
          <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="技術タグ">
            {project.tags.slice(0, 3).map((t) => (
              <li key={t.slug} className="pill">
                {t.name}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-auto flex flex-wrap gap-x-3.5 pt-[9px] text-xs font-normal text-gray-600">
          <span className={few ? "font-bold text-accent" : ""}>
            レビュー{project.review_count}件
          </span>
          {project.last_activity_at && <span>{relativeTime(project.last_activity_at)}に更新</span>}
          <span>{project.widget_connected ? "ウィジェット接続済み" : "フォームでレビュー"}</span>
        </p>
      </div>
    </li>
  );
}
