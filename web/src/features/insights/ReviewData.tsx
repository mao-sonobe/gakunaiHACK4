import type { InsightsReviews } from "../../api/types";
import { formatDuration, percent } from "./DataTab";

/** 数字のカード。届いたレビュー、付箋、使った時間の目安、直した付箋。どの作品でも出る */
export function ReviewTiles({ data }: { data: InsightsReviews }) {
  const d = data.devices;
  const perReview = data.submitted === 0 ? 0 : data.pins / data.submitted;
  const tiles = [
    {
      label: "届いたレビュー",
      value: `${data.submitted}件`,
      note: `PC ${d.pc}・スマホ ${d.mobile + d.tablet}${d.unknown > 0 ? `・不明 ${d.unknown}` : ""}`,
    },
    {
      label: "付箋",
      value: `${data.pins}枚`,
      note: data.submitted === 0 ? "1件あたり —" : `1件あたり${perReview.toFixed(1)}枚`,
    },
    {
      label: "使った時間の目安",
      value: formatDuration(data.median_duration_sec),
      note: "始めてから送るまで（中央値）",
    },
    {
      label: "直した付箋",
      value: `${data.fixed_pins}枚`,
      note:
        data.pins === 0 ? "まだ付箋がありません" : `付箋の${percent(data.fixed_pins / data.pins)}`,
    },
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="card flex flex-col gap-1 p-4">
          <dt className="text-sm text-gray-600">{t.label}</dt>
          <dd className="text-2xl font-extrabold tabular-nums">{t.value}</dd>
          <dd className="text-hint text-gray-600">{t.note}</dd>
        </div>
      ))}
    </dl>
  );
}

/** レビューを始めた → 付箋を貼った → 送った。データタブの「どこまで進んだか」と同じ形の棒 */
export function ReviewFlow({ data }: { data: InsightsReviews }) {
  const f = data.flow;
  if (f.started === 0) return null;
  const steps = [
    { label: "レビューを始めた", n: f.started },
    { label: "付箋を1枚以上貼った", n: f.with_pins },
    { label: "送った", n: f.sent },
  ];
  return (
    <section aria-labelledby="flow-heading" className="flex flex-col gap-3">
      <h3 id="flow-heading" className="font-bold">
        レビューの流れ
      </h3>
      <ol className="card flex flex-col gap-3 p-4">
        {steps.map((s, i) => {
          const prev = i === 0 ? null : steps[i - 1].n;
          return (
            <li key={s.label} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span>{s.label}</span>
                <span className="shrink-0 tabular-nums">
                  {s.n}人
                  {prev !== null && prev > 0 && (
                    <span className="text-gray-600">（前の段から{percent(s.n / prev)}）</span>
                  )}
                </span>
              </div>
              <div className="h-2 rounded-full bg-gray-100" aria-hidden="true">
                <div
                  className="h-2 rounded-full bg-brand"
                  style={{ width: `${(s.n / f.started) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-hint text-gray-600">
        この期間に始めたレビューを数えています。
        {data.drafts > 0
          ? `送らずに止まっている書きかけが${data.drafts}件あります。`
          : "書きかけのまま止まっているものはありません。"}
      </p>
    </section>
  );
}
