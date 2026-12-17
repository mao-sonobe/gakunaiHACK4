import type { PageMeta } from "../../api/types";

/** 50件ずつの前と次 */
export function AdminPager({ meta, onPage }: { meta: PageMeta; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(meta.total / meta.per_page));
  if (last === 1) return null;
  return (
    <nav aria-label="ページ" className="flex items-center gap-4 text-sm">
      <button
        type="button"
        className="btn btn-outline min-h-11 px-4"
        disabled={meta.page <= 1}
        onClick={() => onPage(meta.page - 1)}
      >
        前へ
      </button>
      <p>
        {meta.page}/{last}ページ
      </p>
      <button
        type="button"
        className="btn btn-outline min-h-11 px-4"
        disabled={meta.page >= last}
        onClick={() => onPage(meta.page + 1)}
      >
        次へ
      </button>
    </nav>
  );
}
