import type { AuthorStatus, LockedReview, UnlockedReview } from "../../api/types";
import { Icon } from "../../components/Icon";
import { PinNumber } from "../../components/Thumbnail";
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
    <article className="card flex flex-col gap-4 p-5 sm:p-6">
      <p className="flex flex-wrap gap-x-3 text-sm text-gray-600">
        <span className="font-bold text-ink">{r.reviewer.display_name}</span>
        <span>{relativeTime(r.submitted_at)}</span>
        <span>{deviceLabels[r.device_type]}</span>
      </p>
      <div className="note">
        <h3 className="text-sm font-medium text-gray-700">1つ直すなら</h3>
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
                <span className="flex items-start gap-3">
                  <PinNumber n={i + 1} />
                  <span className="min-w-0">
                    <code className="block truncate text-xs text-gray-600">{pin.page_path}</code>
                    {pin.comment}
                  </span>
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
          className={`btn px-4 text-sm ${r.helpful ? "btn-ink" : "btn-outline"}`}
        >
          <Icon name="thumbsUp" size={16} />
          役に立った
        </button>
        <label className="flex items-center gap-2 text-sm">
          対応状況
          <select
            value={r.author_status}
            disabled={busy}
            onChange={(e) => onStatus(e.target.value as AuthorStatus)}
            className="min-h-11 rounded border border-gray-400 bg-white px-3"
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

/** モザイクの行の長さ。レビューの長さの目安ごとに、行の数が変わる */
const mosaicRows = {
  short: ["92%", "48%"],
  medium: ["96%", "88%", "64%"],
  long: ["98%", "90%", "94%", "84%", "56%"],
} as const;

const sizeLabels = { short: "短め", medium: "ふつう", long: "長め" } as const;

/**
 * まだ読めないレビュー。本文はサーバーから届かないので、長さの目安だけでモザイクを描く。
 * 届いている数が見えると、レビューを書く気持ちにつながる
 */
export function LockedReviewCard({ review: r }: { review: LockedReview }) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-dashed border-gray-400 p-5">
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-gray-600">
        <Icon name="lock" size={16} />
        <span>まだ読めません</span>
        <span>{relativeTime(r.submitted_at)}</span>
        <span>{sizeLabels[r.size]}のレビュー</span>
        {r.pin_count > 0 && <span>付箋{r.pin_count}件</span>}
      </p>
      <div className="flex flex-col gap-2" aria-hidden="true" data-testid="mosaic">
        {mosaicRows[r.size].map((w, i) => (
          <div
            key={i}
            className="h-4 rounded-sm"
            style={{
              width: w,
              backgroundImage:
                "repeating-conic-gradient(#d8d3c6 0% 25%, #ece8de 0% 50%), linear-gradient(90deg, #e2ddd0, #f1ede4)",
              backgroundSize: "10px 10px, 100% 100%",
              backgroundBlendMode: "multiply",
            }}
          />
        ))}
      </div>
    </article>
  );
}
