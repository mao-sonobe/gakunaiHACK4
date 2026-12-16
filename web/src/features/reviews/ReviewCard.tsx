import type { AuthorStatus, LockedReview, UnlockedReview } from "../../api/types";
import { relativeTime } from "../../lib/time";

export const authorStatusLabels: Record<AuthorStatus, string> = {
  none: "未対応",
  planned: "対応予定",
  done: "対応した",
  wontfix: "対応しない",
};

const deviceLabels = {
  pc: "PC",
  mobile: "スマートフォン",
  tablet: "タブレット",
  unknown: "端末不明",
};

function minutes(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

interface Props {
  review: UnlockedReview;
  onHelpful: (on: boolean) => void;
  onStatus: (value: AuthorStatus) => void;
  busy: boolean;
}

/** 読めるレビュー（S-08 レビュータブ） */
export function ReviewCard({ review: r, onHelpful, onStatus, busy }: Props) {
  const reached = r.behavior?.reached_pages ?? [];
  return (
    <article className="flex flex-col gap-3 rounded border border-gray-300 bg-white p-4">
      <p className="flex flex-wrap gap-x-3 text-sm text-gray-600">
        <span>{r.reviewer?.display_name ?? "匿名"}</span>
        <span>{relativeTime(r.submitted_at)}</span>
        <span>{deviceLabels[r.device_type]}</span>
      </p>
      <div>
        <h3 className="text-sm font-medium text-gray-600">1つ直すなら</h3>
        <p className="whitespace-pre-wrap font-bold">{r.one_fix}</p>
      </div>
      {r.stuck_point && (
        <div>
          <h3 className="text-sm font-medium text-gray-600">詰まったところ</h3>
          <p className="whitespace-pre-wrap">{r.stuck_point}</p>
        </div>
      )}
      {r.good_point && (
        <div>
          <h3 className="text-sm font-medium text-gray-600">良かったところ</h3>
          <p className="whitespace-pre-wrap">{r.good_point}</p>
        </div>
      )}
      {r.free_text && (
        <div>
          <h3 className="text-sm font-medium text-gray-600">自由記述</h3>
          <p className="whitespace-pre-wrap">{r.free_text}</p>
        </div>
      )}
      {r.pins.length > 0 && (
        <div>
          <h3 className="text-sm font-medium text-gray-600">付箋</h3>
          <ol className="flex flex-col gap-2">
            {r.pins.map((pin, i) => (
              <li key={pin.id} className="flex flex-col gap-1">
                <span>
                  <span className="mr-2 inline-block rounded-full bg-brand px-2 text-sm text-white">
                    {i + 1}
                  </span>
                  <code className="text-sm">{pin.page_path}</code>：{pin.comment}
                </span>
                {pin.screenshot_url && (
                  <img
                    src={pin.screenshot_url}
                    alt={`付箋${i + 1}を貼った画面`}
                    className="max-w-sm rounded border border-gray-300"
                  />
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
      {r.behavior && reached.length > 0 && (
        <p className="text-sm text-gray-600">
          この人が見た画面：{reached.join(" → ")}（{minutes(r.behavior.duration_sec)}）
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          aria-pressed={r.helpful}
          disabled={busy}
          onClick={() => onHelpful(!r.helpful)}
          className={`rounded border px-3 py-1 ${
            r.helpful ? "border-brand bg-brand text-white" : "border-gray-400"
          }`}
        >
          役に立った
        </button>
        <label className="flex items-center gap-2 text-sm">
          対応状況
          <select
            value={r.author_status}
            disabled={busy}
            onChange={(e) => onStatus(e.target.value as AuthorStatus)}
            className="rounded border border-gray-400 px-2 py-1"
          >
            {(Object.keys(authorStatusLabels) as AuthorStatus[]).map((k) => (
              <option key={k} value={k}>
                {authorStatusLabels[k]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </article>
  );
}

/** まだ読めないレビュー。冒頭をぼかし、鍵の印を付ける */
export function LockedReviewCard({ review: r }: { review: LockedReview }) {
  return (
    <article className="flex flex-col gap-2 rounded border border-dashed border-gray-400 bg-gray-50 p-4">
      <p className="flex flex-wrap gap-x-3 text-sm text-gray-600">
        <span aria-hidden="true">🔒</span>
        <span>まだ読めません</span>
        <span>{relativeTime(r.submitted_at)}</span>
        {r.pin_count > 0 && <span>付箋{r.pin_count}件</span>}
      </p>
      <p className="select-none blur-sm" aria-hidden="true">
        {r.teaser}
      </p>
    </article>
  );
}
