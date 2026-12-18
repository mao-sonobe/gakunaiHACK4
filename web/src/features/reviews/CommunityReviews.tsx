import type { CommunityReview } from "../../api/types";
import { Avatar } from "../../components/Avatar";
import { relativeTime } from "../../lib/time";
import { PinShot } from "./PinPlace";

const devices: Record<string, string> = {
  pc: "PC",
  mobile: "スマートフォン",
  tablet: "タブレット",
};

/**
 * 作品ページの「みんなのレビュー」。コメント欄のように、新しいものから並べる（docs/05_screens.md の S-02）。
 * 1件は、書いた人と、その人が貼った付箋。付箋は番号、コメント、写真（あれば）
 */
export function CommunityReviews({
  reviews,
  label = "みんなのレビュー",
}: {
  reviews: CommunityReview[];
  label?: string;
}) {
  return (
    <ol className="flex flex-col divide-y divide-gray-200" aria-label={label}>
      {reviews.map((r) => {
        const legacy = [r.one_fix, r.stuck_point, r.good_point, r.free_text].filter(
          (t): t is string => !!t && t.trim() !== "",
        );
        return (
          <li key={r.id} className="flex gap-3 py-5 first:pt-0">
            <Avatar name={r.reviewer.display_name} affiliation={r.reviewer.affiliation} />
            <div className="flex min-w-0 flex-1 flex-col gap-2.5">
              <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-bold">{r.reviewer.display_name}</span>
                {r.mine && (
                  <span className="rounded-full bg-note px-2 text-xs font-bold">あなた</span>
                )}
                <span className="text-gray-600">
                  {[
                    r.submitted_at && relativeTime(r.submitted_at),
                    r.device_type && devices[r.device_type],
                  ]
                    .filter(Boolean)
                    .join("・")}
                </span>
              </p>
              {legacy.map((t, i) => (
                <p key={i} className="whitespace-pre-wrap break-words">
                  {t}
                </p>
              ))}
              {r.pins.length > 0 && (
                <ol className="flex flex-col gap-3">
                  {r.pins.map((pin, i) => (
                    <li key={pin.id} className="flex flex-col gap-2">
                      <p className="flex items-start gap-2">
                        <span className="mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-note px-1 text-[11px] font-bold">
                          {i + 1}
                        </span>
                        <span className="min-w-0 whitespace-pre-wrap break-words">
                          {pin.comment}
                          {pin.page_path !== "/" && (
                            <code className="ml-2 font-mono text-hint text-gray-600">
                              {pin.page_path}
                            </code>
                          )}
                        </span>
                      </p>
                      {pin.screenshot_url && (
                        <PinShot pin={pin} n={i + 1} className="ml-7 max-w-xs" />
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
