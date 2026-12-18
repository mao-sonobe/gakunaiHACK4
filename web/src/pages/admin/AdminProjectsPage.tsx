import { useState } from "react";
import { Link } from "react-router-dom";
import { FormAlert } from "../../components/FormAlert";
import {
  useAdminProjects,
  useDeleteProject,
  useUpdateProjectVisibility,
} from "../../features/admin/useAdmin";
import { formMessage } from "../../lib/errors";
import { relativeTime } from "../../lib/time";
import { AdminLayout } from "./AdminLayout";
import { AdminPager } from "./AdminPager";

/** S-18 運営：作品。問題のある作品を非公開にする、戻す、消す */
export function AdminProjectsPage() {
  const [q, setQ] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private" | "">("");
  const [page, setPage] = useState(1);
  const { data, isPending, error } = useAdminProjects({
    q,
    visibility: visibility || undefined,
    page,
  });
  const update = useUpdateProjectVisibility();
  const remove = useDeleteProject();
  const busy = update.isPending || remove.isPending;

  return (
    <AdminLayout title="作品">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="font-bold">作品名で探す</span>
          <input
            type="search"
            className="field w-72"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="font-bold">公開</span>
          <select
            className="field"
            value={visibility}
            onChange={(e) => {
              setVisibility(e.target.value as "public" | "private" | "");
              setPage(1);
            }}
          >
            <option value="">すべて</option>
            <option value="public">公開</option>
            <option value="private">非公開</option>
          </select>
        </label>
      </div>
      <FormAlert message={formMessage(update.error ?? remove.error)} />
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error || !data ? (
        <FormAlert message={formMessage(error) ?? "作品を読み込めませんでした。"} />
      ) : data.projects.length === 0 ? (
        <p>当てはまる作品はありません。</p>
      ) : (
        <>
          <p className="text-sm text-gray-600">{data.meta.total}作品</p>
          <ul className="card divide-y divide-gray-200">
            {data.projects.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">
                    <Link to={`/projects/${p.slug}`} className="link">
                      {p.title}
                    </Link>
                    {p.visibility === "private" && (
                      <span className="ml-2 rounded bg-gray-200 px-1.5 py-0.5 text-xs">非公開</span>
                    )}
                  </p>
                  <p className="text-sm text-gray-600">{p.members || "メンバーなし"}</p>
                  <p className="text-sm text-gray-600">
                    レビュー{p.review_count}件・
                    {p.widget_connected ? "ウィジェットあり" : "ウィジェットなし"}・
                    {p.last_activity_at
                      ? `最後の更新${relativeTime(p.last_activity_at)}`
                      : "更新の記録なし"}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-outline min-h-11 px-4 text-sm"
                  disabled={busy}
                  onClick={() => {
                    const to = p.visibility === "public" ? "private" : "public";
                    if (
                      to === "private" &&
                      !window.confirm(
                        `「${p.title}」を非公開にします。作品一覧に出なくなります。よろしいですか？`,
                      )
                    )
                      return;
                    update.mutate({ id: p.id, visibility: to });
                  }}
                >
                  {p.visibility === "public" ? "非公開にする" : "公開に戻す"}
                  <span className="sr-only">（{p.title}）</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline min-h-11 px-4 text-sm text-danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        `「${p.title}」を消します。作品のページと一覧から見えなくなり、元に戻せません。届いたレビューは、書いた人のマイページに残ります。よろしいですか？`,
                      )
                    )
                      remove.mutate(p.id);
                  }}
                >
                  消す
                  <span className="sr-only">（{p.title}）</span>
                </button>
              </li>
            ))}
          </ul>
          <AdminPager meta={data.meta} onPage={setPage} />
        </>
      )}
    </AdminLayout>
  );
}
