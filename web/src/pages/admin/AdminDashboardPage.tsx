import type { ReactNode } from "react";
import type { AdminDashboard, Rate, SurvivalGroup } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useAdminDashboard } from "../../features/admin/useAdmin";
import { formMessage } from "../../lib/errors";
import { AdminLayout } from "./AdminLayout";

const originLabels: Record<string, string> = {
  hackathon: "学内ハッカソン",
  personal: "個人開発",
  class: "授業課題",
  other: "その他",
};

/**
 * 割合の見せ方。作品が少ないうちは割合だと大げさに見えるので、数で見せる（docs/10_analytics.md の2.3）
 * 分母が0なら「まだありません」
 */
export function ratio(
  part: number,
  whole: number,
  rate: Rate,
  small: boolean,
  unit: string,
): string {
  if (whole === 0 || rate === null) return "まだありません";
  if (small) return `${part}/${whole}${unit}`;
  return `${Math.round(rate * 100)}%（${part}/${whole}${unit}）`;
}

/** S-17 運営：ダッシュボード */
export function AdminDashboardPage() {
  const { data, isPending, error, refresh } = useAdminDashboard();
  return (
    <AdminLayout title="ダッシュボード">
      {isPending ? (
        <p>集計しています</p>
      ) : error || !data ? (
        <FormAlert message={formMessage(error) ?? "数字を読み込めませんでした。"} />
      ) : (
        <Dashboard data={data} refreshing={refresh.isPending} onRefresh={() => refresh.mutate()} />
      )}
      <FormAlert message={formMessage(refresh.error)} />
    </AdminLayout>
  );
}

function Dashboard({
  data: d,
  refreshing,
  onRefresh,
}: {
  data: AdminDashboard;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const s = d.small_sample;
  const m = d.metrics;
  const p = d.platform;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-4">
        <p className="text-sm text-gray-600">
          {new Date(d.computed_at).toLocaleString("ja-JP")}に集計しました。
        </p>
        <Button type="button" variant="secondary" onClick={onRefresh} disabled={refreshing}>
          {refreshing ? "集計しています" : "集計し直す"}
        </Button>
      </div>
      {s && <p className="note text-sm">作品がまだ少ないので、割合ではなく数で出しています。</p>}

      <section aria-labelledby="key-metric" className="card flex flex-col gap-2 p-6">
        <h2 id="key-metric" className="font-bold">
          レビューのあとに更新された作品
        </h2>
        <p className="text-4xl font-extrabold">
          {ratio(
            m.updated_after_review.broad,
            m.updated_after_review.received_review,
            m.updated_after_review.broad_rate,
            s,
            "作品",
          )}
        </p>
        <p className="text-sm text-gray-600">
          レビューを受け取った作品のうち、そのあと30日以内にコミットか更新ログがあった作品です。更新ログでレビューに対応したと書かれたものは
          {m.updated_after_review.confirmed}作品です。
        </p>
      </section>

      <section aria-labelledby="metrics" className="flex flex-col gap-3">
        <h2 id="metrics" className="text-xl font-bold">
          全体の数字
        </h2>
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Metric label="登録されている作品" value={`${m.projects.count}作品`}>
            {Object.entries(m.projects.by_origin)
              .map(([k, v]) => `${originLabels[k] ?? k} ${v}`)
              .join("、")}
          </Metric>
          <Metric label="レビュー" value={`${m.reviews.count}件`}>
            書いた人は{m.reviews.reviewers}人。作品あたりの中央値は
            {m.reviews.median_per_project ?? "-"}件
          </Metric>
          <Metric
            label="レビューを書いた人の割合"
            value={ratio(
              p.reviewer_share.reviewers,
              p.reviewer_share.members,
              p.reviewer_share.rate,
              s,
              "人",
            )}
          >
            直近{p.reviewer_share.period_days}日
          </Metric>
          <Metric label="レビューが1件もない作品" value={`${p.zero_review_projects.count}作品`}>
            公開から{p.zero_review_projects.days}日以上たったもの
          </Metric>
          <Metric
            label="「役に立った」が付いたレビュー"
            value={ratio(p.helpful.helpful, p.helpful.unlocked, p.helpful.rate, s, "件")}
          >
            作者が読めるようになったレビューのうち
          </Metric>
          <Metric
            label="1か月たっても続いている作品"
            value={ratio(
              m.active_after_month.active,
              m.active_after_month.eligible,
              m.active_after_month.rate,
              s,
              "作品",
            )}
          >
            登録から30日以上たった作品のうち
          </Metric>
          <Metric
            label="レビューから更新までの日数"
            value={
              m.days_to_update.median === null
                ? "まだありません"
                : `中央値${m.days_to_update.median}日`
            }
          >
            更新した{m.days_to_update.updated}作品、まだの{m.days_to_update.not_yet}作品
          </Metric>
          <Metric
            label="読めるようになったあとに書かれたレビュー"
            value={ratio(
              d.post_unlock.total.after_unlock,
              d.post_unlock.total.written,
              d.post_unlock.total.rate,
              s,
              "件",
            )}
          >
            読めるようになってからも、ほかの作品にレビューを書き続けているか
          </Metric>
        </dl>
      </section>

      <SurvivalSection survival={d.survival} />
    </div>
  );
}

function Metric({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: ReactNode;
}) {
  return (
    <div className="card flex flex-col gap-1 p-5">
      <dt className="text-sm font-bold text-gray-700">{label}</dt>
      <dd className="text-2xl font-extrabold">{value}</dd>
      {children && <dd className="text-sm text-gray-600">{children}</dd>}
    </div>
  );
}

const groups = [
  { key: "with_reviews", label: "レビューを受け取った作品", color: "#3758bc", dash: "" },
  { key: "without_reviews", label: "受け取っていない作品", color: "#6b7280", dash: "6 4" },
] as const;

/** 継続率（生存曲線）。止まった作品があった日ごとに下がる階段の形 */
function SurvivalSection({ survival }: { survival: AdminDashboard["survival"] }) {
  const all = survival.all;
  const maxDay = Math.max(
    survival.inactive_days * 3,
    ...[all, survival.with_reviews, survival.without_reviews].flatMap((g) =>
      g.steps.map((x) => x.day),
    ),
  );
  return (
    <section aria-labelledby="survival" className="flex flex-col gap-3">
      <h2 id="survival" className="text-xl font-bold">
        作品が続いているか
      </h2>
      <p className="text-sm text-gray-600">
        最後のコミットか更新ログから{survival.inactive_days}
        日なにもないと、止まったと数えます。登録から何日目まで、何割の作品が続いているかの線です。
      </p>
      <div className="card p-5">
        <SurvivalChart groups={survival} maxDay={maxDay} />
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {groups.map((g) => (
            <li key={g.key} className="flex items-center gap-2">
              <svg width="28" height="8" aria-hidden="true">
                <line
                  x1="0"
                  y1="4"
                  x2="28"
                  y2="4"
                  stroke={g.color}
                  strokeWidth="3"
                  strokeDasharray={g.dash}
                />
              </svg>
              {g.label}
            </li>
          ))}
        </ul>
      </div>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">作品が続いている割合の表</caption>
        <thead>
          <tr className="border-b border-gray-300">
            <th scope="col" className="py-2">
              作品
            </th>
            <th scope="col">数</th>
            <th scope="col">止まった</th>
            <th scope="col">30日目に続いている割合</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ["すべて", all],
              ["レビューを受け取った作品", survival.with_reviews],
              ["受け取っていない作品", survival.without_reviews],
            ] as [string, SurvivalGroup][]
          ).map(([label, g]) => (
            <tr key={label} className="border-b border-gray-200">
              <th scope="row" className="py-2 font-normal">
                {label}
              </th>
              <td>{g.projects}</td>
              <td>{g.stopped}</td>
              <td>{g.at_30_days === null ? "-" : `${Math.round(g.at_30_days * 100)}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const W = 600;
const H = 240;
const PAD = { l: 44, r: 12, t: 12, b: 32 };

/** 階段の線の点。0日目は1（100%）から始め、steps の日に下がる */
export function stepPoints(g: SurvivalGroup, maxDay: number): string {
  const x = (day: number) => PAD.l + (day / maxDay) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v) * (H - PAD.t - PAD.b);
  const pts: string[] = [`${x(0)},${y(1)}`];
  let cur = 1;
  for (const s of g.steps) {
    pts.push(`${x(s.day)},${y(cur)}`, `${x(s.day)},${y(s.survival)}`);
    cur = s.survival;
  }
  pts.push(`${x(maxDay)},${y(cur)}`);
  return pts.join(" ");
}

function SurvivalChart({
  groups: sv,
  maxDay,
}: {
  groups: AdminDashboard["survival"];
  maxDay: number;
}) {
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const dayTicks = [0, Math.round(maxDay / 3), Math.round((maxDay * 2) / 3), maxDay];
  const y = (v: number) => PAD.t + (1 - v) * (H - PAD.t - PAD.b);
  const x = (day: number) => PAD.l + (day / maxDay) * (W - PAD.l - PAD.r);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="作品が続いている割合の線グラフ。数は下の表にあります"
      className="w-full"
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="#e5e7eb" />
          <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#4b5563">
            {t * 100}%
          </text>
        </g>
      ))}
      {dayTicks.map((d) => (
        <text key={d} x={x(d)} y={H - 10} textAnchor="middle" fontSize="11" fill="#4b5563">
          {d}日
        </text>
      ))}
      {groups.map((g) => (
        <polyline
          key={g.key}
          points={stepPoints(sv[g.key], maxDay)}
          fill="none"
          stroke={g.color}
          strokeWidth="3"
          strokeDasharray={g.dash}
        />
      ))}
    </svg>
  );
}
