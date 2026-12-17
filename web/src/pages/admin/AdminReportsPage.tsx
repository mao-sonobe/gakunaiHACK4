import { useState } from "react";
import { Link } from "react-router-dom";
import type { AdminReport, ReportReason } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import {
  useAdminReports,
  useResolveReport,
  useSetReviewStatus,
} from "../../features/admin/useAdmin";
import { formMessage } from "../../lib/errors";
import { AdminLayout } from "./AdminLayout";

export const reasonLabels: Record<ReportReason, string> = {
  abuse: "攻撃的、失礼",
  spam: "宣伝、関係のない内容",
  personal_info: "個人の情報",
  other: "そのほか",
};

/** S-18 運営：通報。レビューを隠すか、そのまま残すかを決める */
export function AdminReportsPage() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const { data, isPending, error } = useAdminReports(status);
  const resolve = useResolveReport();
  const setReview = useSetReviewStatus();

  return (
    <AdminLayout title="通報">
      <div role="group" aria-label="表示する通報" className="flex gap-2">
        {(
          [
            ["open", "まだ対応していない"],
            ["resolved", "対応した"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={status === v}
            onClick={() => setStatus(v)}
            className={`btn min-h-11 px-4 text-sm ${status === v ? "btn-ink" : "btn-outline"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <FormAlert message={formMessage(resolve.error) ?? formMessage(setReview.error)} />
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error || !data ? (
        <FormAlert message={formMessage(error) ?? "通報を読み込めませんでした。"} />
      ) : data.length === 0 ? (
        <p>
          {status === "open"
            ? "対応していない通報はありません。"
            : "対応した通報はまだありません。"}
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {data.map((r) => (
            <ReportItem
              key={r.id}
              report={r}
              busy={resolve.isPending || setReview.isPending}
              onResolve={(resolution) => {
                if (
                  resolution === "hidden" &&
                  !window.confirm(
                    "このレビューを隠します。作者からも見えなくなります。よろしいですか？",
                  )
                )
                  return;
                resolve.mutate({ id: r.id, resolution });
              }}
              onRestore={(reviewId) => setReview.mutate({ id: reviewId, status: "submitted" })}
            />
          ))}
        </ul>
      )}
    </AdminLayout>
  );
}

function ReportItem({
  report: r,
  busy,
  onResolve,
  onRestore,
}: {
  report: AdminReport;
  busy: boolean;
  onResolve: (resolution: "hidden" | "kept") => void;
  onRestore: (reviewId: string) => void;
}) {
  const rv = r.review;
  return (
    <li className="card flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-bold">
          {reasonLabels[r.reason]}
          {r.report_count > 1 && (
            <span className="ml-2 text-sm font-normal text-gray-600">
              このレビューへの通報{r.report_count}件
            </span>
          )}
        </h2>
        <p className="text-sm text-gray-600">
          {r.reporter.display_name}さんが{new Date(r.created_at).toLocaleString("ja-JP")}に通報
        </p>
      </div>
      {r.detail && <p className="note text-sm">{r.detail}</p>}
      {rv ? (
        <div className="flex flex-col gap-2 rounded border border-gray-200 p-4 text-sm">
          <p className="text-gray-600">
            {r.project ? (
              <Link to={`/projects/${r.project.slug}`} className="link">
                {r.project.title}
              </Link>
            ) : (
              "消された作品"
            )}
            へのレビュー。書いた人：{rv.reviewer.display_name}
            {rv.is_anonymous && "（作者には匿名で見えています）"}
            {rv.status === "hidden" && "。いまは隠しています"}
          </p>
          <ReviewField label="1つ直すなら" text={rv.one_fix} />
          <ReviewField label="詰まったところ" text={rv.stuck_point} />
          <ReviewField label="良かったところ" text={rv.good_point} />
          <ReviewField label="自由記述" text={rv.free_text} />
          {rv.pins.length > 0 && (
            <ReviewField
              label="付箋"
              text={rv.pins.map((p) => `${p.page_path}：${p.comment}`).join("\n")}
            />
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-600">レビューは消されています。</p>
      )}
      {r.resolved_at ? (
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <p>
            {r.resolution === "hidden" ? "隠しました" : "そのまま残しました"}（
            {new Date(r.resolved_at).toLocaleString("ja-JP")}）
          </p>
          {rv?.status === "hidden" && (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => onRestore(rv.id)}
            >
              レビューを戻す
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button type="button" disabled={busy} onClick={() => onResolve("hidden")}>
            レビューを隠す
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() => onResolve("kept")}
          >
            問題なしとして残す
          </Button>
        </div>
      )}
    </li>
  );
}

function ReviewField({ label, text }: { label: string; text: string }) {
  if (!text) return null;
  return (
    <div>
      <p className="font-bold">{label}</p>
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}
