import { useUpdateLogs } from "./useImprove";

const day = new Intl.DateTimeFormat("ja-JP", { month: "long", day: "numeric" });

/** 更新ログの時系列（S-02）。読み込めないときは、作品のじゃまをしないよう何も出さない */
export function UpdateTimeline({ slug }: { slug: string }) {
  const { data } = useUpdateLogs(slug);
  if (!data || data.length === 0) return null;
  return (
    <section className="flex flex-col gap-[15px]">
      <h2 className="text-xl font-black">更新ログ</h2>
      <ol className="flex flex-col gap-[22px] border-l-2 border-gray-200">
        {data.map((log, i) => (
          <li key={log.id} className="relative pl-[17px]">
            <span
              aria-hidden="true"
              className={`absolute -left-[7px] top-[7px] h-3 w-3 rounded-full ${i === 0 ? "bg-brand" : "bg-gray-300"}`}
            />
            <time dateTime={log.published_at} className="block text-xs font-normal text-gray-600">
              {day.format(new Date(log.published_at))}
            </time>
            <h3 className="font-bold leading-[25px]">{log.title}</h3>
            {log.body && <p className="whitespace-pre-wrap text-sm text-gray-700">{log.body}</p>}
            <p className="flex flex-wrap gap-x-4 text-[13px] leading-5">
              {log.review_count > 0 && (
                <span className="text-link">レビュー{log.review_count}件に対応</span>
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
