import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ProjectReason, ProjectSummary } from "../api/types";
import { reasonLabels } from "../lib/labels";
import { relativeTime } from "../lib/time";
import { Avatar } from "./Avatar";
import { Thumbnail } from "./Thumbnail";

/**
 * 作品カード（docs/05_screens.md の S-01、FigmaのA1）。カードのどこを押しても作品へ移る。
 * children は概要の下に足す行（S-21の、自分のレビューのようす）
 */
export function ProjectCard({
  project,
  children,
}: {
  project: ProjectSummary;
  children?: ReactNode;
}) {
  const author = project.members[0];
  return (
    <li className="card relative flex flex-col overflow-hidden transition-colors focus-within:border-ink hover:border-ink">
      <Thumbnail
        slug={project.slug}
        url={project.thumbnail_url}
        className="aspect-[368/145] w-full"
      />
      <div className="flex flex-1 flex-col px-[18px] pb-[21px] pt-[15px]">
        <h2 className="text-card font-black">
          <Link to={`/projects/${project.slug}`} className="after:absolute after:inset-0">
            {project.title}
          </Link>
        </h2>
        <p className="mt-1.5 line-clamp-2 text-sm text-gray-700">{project.summary}</p>
        {project.reason && <ReasonChip reason={project.reason} />}
        {children}
        <p className="mt-auto flex items-center gap-2 pt-[17px] text-[13px] font-normal">
          {author && (
            <>
              <Avatar name={author.display_name} size="sm" />
              <span>{author.display_name}</span>
            </>
          )}
          {project.last_activity_at && (
            <span className="text-gray-600">{relativeTime(project.last_activity_at)}に更新</span>
          )}
        </p>
      </div>
    </li>
  );
}

/** 先に出している理由。黄はまだレビューがない作品、緑は直している作品 */
export function ReasonChip({ reason }: { reason: NonNullable<ProjectReason> }) {
  return (
    <span
      className={`mt-[10.5px] self-start rounded-md px-2 py-[3px] text-xs font-bold ${
        reason === "no_reviews" ? "bg-[#fcf2c7] text-[#8c660d]" : "bg-[#ecf4e9] text-[#386b33]"
      }`}
    >
      {reasonLabels[reason]}
    </span>
  );
}
