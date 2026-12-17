import { useUpdateLogs } from "./useImprove";

const day = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric" });

/** 更新ログの時系列（S-02）。読み込めないときは、作品のじゃまをしないよう何も出さない */
export function UpdateTimeline({ slug }: { slug: string }) {
  const { data } = useUpdateLogs(slug);
  if (!data || data.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-xl font-bold">更新ログ</h2>
      <ol className="ml-1.5 flex flex-col gap-6 border-l-2 border-gray-200">
        {data.map((log, i) => (
          <li key={log.id} className="relative pl-5">
            <span
              aria-hidden="true"
              className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full ${i === 0 ? "bg-brand" : "bg-gray-300"}`}
            />
            <time dateTime={log.published_at} className="text-xs text-gray-600">
              {day.format(new Date(log.published_at))}
            </time>
            <h3 className="font-bold">{log.title}</h3>
            {log.body && <p className="whitespace-pre-wrap text-sm text-gray-700">{log.body}</p>}
            <p className="flex flex-wrap gap-x-4 text-sm">
              {log.review_count > 0 && (
                <span className="font-medium text-brand">レビュー{log.review_count}件に対応</span>
              )}
              {log.change_url && (
                <a href={log.change_url} target="_blank" rel="noopener noreferrer" className="link">
                  変更を見る
                </a>
              )}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
