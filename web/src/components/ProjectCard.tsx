import { Link } from "react-router-dom";
import type { ProjectSummary } from "../api/types";
import { originLabels } from "../lib/labels";
import { relativeTime } from "../lib/time";

/** 作品カード（docs/05_screens.md の S-01） */
export function ProjectCard({ project }: { project: ProjectSummary }) {
  return (
    <li className="flex flex-col gap-2 rounded border border-gray-300 bg-white p-4">
      <h2 className="text-lg font-bold">
        <Link to={`/projects/${project.slug}`} className="hover:underline">
          {project.title}
        </Link>
      </h2>
      <p className="text-gray-700">{project.summary}</p>
      {project.tags.length > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label="技術タグ">
          {project.tags.slice(0, 3).map((t) => (
            <li key={t.slug} className="rounded bg-brand-light px-2 text-sm text-brand-dark">
              {t.name}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-auto flex flex-wrap gap-x-3 text-sm text-gray-600">
        <span>{originLabels[project.origin.type]}</span>
        <span>レビュー{project.review_count}件</span>
        {project.last_activity_at && <span>{relativeTime(project.last_activity_at)}に更新</span>}
        {project.widget_connected && <span>付箋レビューできます</span>}
      </p>
    </li>
  );
}
