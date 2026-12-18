import { Link } from "react-router-dom";
import { ProjectCard } from "../../components/ProjectCard";
import { usePickTo } from "../../features/home/PickSheet";
import { useSupportedProjects } from "../../features/projects/useProjects";

/** S-21 応援したい作品（自分がレビューを送った作品） */
export function SupportingPage() {
  const { data, isPending, isError } = useSupportedProjects();
  const pickTo = usePickTo();
  return (
    <section aria-labelledby="supporting-heading" className="flex flex-col gap-[29px] sm:pt-[9px]">
      <div className="flex flex-col gap-2">
        <h1 id="supporting-heading" className="text-2xl font-black">
          応援したい作品
        </h1>
        <p className="text-sm text-gray-600">
          レビューを送った作品です。送った日が新しい順に並べています。
        </p>
      </div>
      {isPending && <p>読み込んでいます</p>}
      {isError && (
        <p role="alert" className="text-danger">
          作品を読み込めませんでした。時間をおいて開き直してください。
        </p>
      )}
      {data && data.length === 0 && (
        <div className="flex flex-col items-start gap-4 rounded-lg border border-dashed border-gray-400 p-8">
          <p>まだレビューを送った作品はありません。</p>
          <Link to={pickTo} className="btn btn-ink px-[21px]">
            レビューを書く
          </Link>
        </div>
      )}
      {data && data.length > 0 && (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p) => (
            <ProjectCard key={p.id} project={p} />
          ))}
        </ul>
      )}
    </section>
  );
}
