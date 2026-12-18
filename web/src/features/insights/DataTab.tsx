import { useId, useState } from "react";
import type {
  HeatmapDevice,
  Insights,
  InsightsPage,
  InsightsPeriod,
  InsightsReviews,
} from "../../api/types";
import { screenName } from "../reviews/VoiceBoard";
import { ReviewFlow, ReviewTiles } from "./ReviewData";
import { useInsights } from "./useInsights";

const periods: { id: InsightsPeriod; label: string }[] = [
  { id: "7", label: "7日" },
  { id: "30", label: "30日" },
  { id: "all", label: "全期間" },
];

/** 21 → 「21秒」、95 → 「1分35秒」 */
export function formatDuration(sec: number | null): string {
  if (sec === null) return "—";
  if (sec < 60) return `${sec}秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s === 0 ? `${m}分` : `${m}分${s}秒`;
}

export const percent = (r: number) => `${Math.round(r * 100)}%`;

/** "2026-12-16" → 「12月16日」 */
export const shortDate = (d: string) => {
  const [, m, day] = d.split("-");
  return `${Number(m)}月${Number(day)}日`;
};

/** マスの位置を「右下あたり」のような言葉にする */
export function placeWords(x: number, y: number, grid: number): string {
  const third = (v: number) => (v < grid / 3 ? 0 : v < (grid * 2) / 3 ? 1 : 2);
  const h = ["左", "まんなか", "右"][third(x)];
  const v = ["上", "まんなか", "下"][third(y)];
  if (h === "まんなか" && v === "まんなか") return "まんなかあたり";
  if (h === "まんなか") return `まんなかの${v}あたり`;
  if (v === "まんなか") return `${h}のまんなかあたり`;
  return `${h}${v}あたり`;
}

/** S-08 のデータタブ：作品を使った人の動き（docs/05_screens.md、docs/10_analytics.md の2.1と6章） */
export function DataTab({ slug }: { slug: string }) {
  const [days, setDays] = useState<InsightsPeriod>("30");
  const [path, setPath] = useState<string | null>(null);
  const [device, setDevice] = useState<HeatmapDevice>("pc");
  const insights = useInsights(slug, { days, path, device });
  const data = insights.data;

  return (
    <section className="flex flex-col gap-8" aria-labelledby="data-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="data-heading" className="text-xl font-black">
          使われ方
        </h2>
        <div role="group" aria-label="期間" className="flex gap-2">
          {periods.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={days === p.id}
              onClick={() => setDays(p.id)}
              className={`btn min-h-11 px-4 text-sm ${days === p.id ? "btn-ink" : "btn-outline"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {insights.isPending ? (
        <p>読み込んでいます</p>
      ) : insights.error || !data ? (
        <p role="alert" className="text-danger">
          使われ方を読み込めませんでした。時間をおいて開き直してください。
        </p>
      ) : (
        <Body data={data} onPickPath={setPath} device={device} onDevice={setDevice} />
      )}
    </section>
  );
}

/**
 * 上から、数字のカード、画面ごとの表、作品の中での動き（ウィジェットがあるときだけ）、レビューの流れ。
 * 画面ごとの表は、付箋の数はどの作品でも、セッションや離脱率はウィジェットがあるときだけ出す
 */
function Body({
  data,
  onPickPath,
  device,
  onDevice,
}: {
  data: Insights;
  onPickPath: (p: string) => void;
  device: HeatmapDevice;
  onDevice: (d: HeatmapDevice) => void;
}) {
  const r = data.reviews;
  const hasBehavior = data.sessions > 0;
  if (!hasBehavior && r.submitted === 0 && r.flow.started === 0) {
    return <p className="note">この期間に届いたレビューはまだありません。</p>;
  }

  return (
    <>
      {data.truncated && (
        <p className="note">記録が多いので、新しいものから一部だけを数えています。</p>
      )}
      <ReviewTiles data={r} />
      <PagesTable
        pages={data.pages}
        screens={r.screens}
        hasBehavior={hasBehavior}
        onPickPath={onPickPath}
      />
      <section aria-labelledby="behavior-heading" className="flex flex-col gap-8">
        <h3 id="behavior-heading" className="text-lg font-black">
          作品の中での動き
        </h3>
        {hasBehavior ? (
          <>
            {!data.tracking_enabled && (
              <p className="note">
                いまは行動ログを止めています。止める前の記録だけを出しています。
              </p>
            )}
            <Tiles data={data} />
            <Daily
              title="日ごとのセッション"
              unit="セッション"
              items={data.daily.map((x) => ({ date: x.date, n: x.sessions }))}
            />
            <div className="grid gap-8 lg:grid-cols-2">
              <Funnel funnel={data.funnel} />
              <DeadClicks items={data.dead_clicks} />
            </div>
            <Heatmap data={data} device={device} onDevice={onDevice} onPickPath={onPickPath} />
            <p className="text-sm text-gray-600">
              数は、作品に入れたウィジェットで、使った人が同意したときだけ集めています。だれが使ったかは記録しません。
            </p>
          </>
        ) : (
          <p className="note">
            どの画面をどれくらい見たか、どこで閉じられたか、エラーが出たかは、ウィジェットを入れている作品だけに出ます。
          </p>
        )}
      </section>
      <div className="grid gap-8 lg:grid-cols-2">
        <ReviewFlow data={r} />
        <Daily
          title="日ごとに届いたレビュー"
          unit="件"
          items={r.daily.map((x) => ({ date: x.date, n: x.reviews }))}
        />
      </div>
      <p className="text-sm text-gray-600">
        付箋とレビューの数は、届いたレビューから数えています。まだ読めないレビューも数に入れますが、文や書いた人はここには出しません。
      </p>
    </>
  );
}

function Tiles({ data }: { data: Insights }) {
  const d = data.devices;
  const tiles = [
    { label: "セッション", value: `${data.sessions}`, note: "作品を開いた回数" },
    {
      label: "レビュアーのセッション",
      value: `${data.reviewer_sessions}`,
      note: "レビュー中に開いた回数",
    },
    { label: "平均滞在時間", value: formatDuration(data.avg_session_sec), note: "1回あたり" },
    {
      label: "端末",
      value: `PC ${d.pc}・スマホ ${d.mobile}`,
      note:
        d.tablet + d.unknown > 0 ? `タブレット ${d.tablet}・不明 ${d.unknown}` : "セッションの数",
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

/** 日ごとの数。1つの色の棒で、押さえると日付と数が出る。読み上げには表を使う */
export function Daily({
  title,
  unit,
  items: daily,
}: {
  title: string;
  unit: string;
  items: { date: string; n: number }[];
}) {
  const id = useId();
  if (daily.length === 0) return null;
  const max = Math.max(1, ...daily.map((d) => d.n));
  const labels = new Set([0, Math.floor((daily.length - 1) / 2), daily.length - 1]);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="font-bold">
        {title}
      </h3>
      <div className="card p-4" aria-hidden="true">
        <div className="flex items-end justify-between gap-3">
          <span className="text-xs tabular-nums text-gray-600">{max}</span>
        </div>
        <div className="flex h-40 items-end gap-[2px] border-b border-gray-300">
          {daily.map((d) => (
            <div
              key={d.date}
              title={`${shortDate(d.date)}：${d.n}${unit}`}
              className="group relative flex h-full flex-1 items-end"
            >
              <div
                className="w-full rounded-t-[4px] bg-brand group-hover:bg-brand-dark"
                style={{
                  height: `${(d.n / max) * 100}%`,
                  minHeight: d.n > 0 ? 2 : 0,
                }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-[2px] text-xs text-gray-600">
          {daily.map((d, i) => (
            <span key={d.date} className="flex-1 whitespace-nowrap text-center">
              {labels.has(i) ? shortDate(d.date) : ""}
            </span>
          ))}
        </div>
      </div>
      {/* sr-only は表には効かない（表は中身の高さまで伸び、ページが下に長くなる）ので、外の div に付ける */}
      <div className="sr-only">
        <table>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">日付</th>
              <th scope="col">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {daily.map((d) => (
              <tr key={d.date}>
                <td>{shortDate(d.date)}</td>
                <td>{d.n}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

type SortKey = "sessions" | "pins" | "exit_rate";

interface ScreenRow {
  path: string;
  page: InsightsPage | null;
  pins: number;
  fixed: number;
}

/** 行動ログの画面と、付箋の画面を、パスでまとめて1つの表にする */
export function screenRows(
  pages: InsightsPage[],
  screens: InsightsReviews["screens"],
): ScreenRow[] {
  const rows = new Map<string, ScreenRow>();
  for (const p of pages) rows.set(p.path, { path: p.path, page: p, pins: 0, fixed: 0 });
  for (const s of screens) {
    const row = rows.get(s.path) ?? { path: s.path, page: null, pins: 0, fixed: 0 };
    rows.set(s.path, { ...row, pins: s.pins, fixed: s.fixed });
  }
  return [...rows.values()];
}

/** 画面ごとの表。データタブでいちばん大事な表なので、数字のカードのすぐ下に置く */
function PagesTable({
  pages,
  screens,
  hasBehavior,
  onPickPath,
}: {
  pages: InsightsPage[];
  screens: InsightsReviews["screens"];
  hasBehavior: boolean;
  onPickPath: (p: string) => void;
}) {
  const [sort, setSort] = useState<SortKey>(hasBehavior ? "sessions" : "pins");
  const rows = screenRows(hasBehavior ? pages : [], screens);
  const key = !hasBehavior ? "pins" : sort;
  rows.sort((a, b) => {
    const s = (r: ScreenRow) => r.page?.sessions ?? 0;
    const e = (r: ScreenRow) => r.page?.exit_rate ?? -1;
    if (key === "pins") return b.pins - a.pins || s(b) - s(a);
    if (key === "exit_rate") return e(b) - e(a) || s(b) - s(a);
    return s(b) - s(a) || b.pins - a.pins;
  });
  if (rows.length === 0) return null;
  const sorts: { id: SortKey; label: string }[] = hasBehavior
    ? [
        { id: "sessions", label: "よく見られた順" },
        { id: "exit_rate", label: "離脱率の高い順" },
        { id: "pins", label: "付箋の多い順" },
      ]
    : [];
  const num = "px-4 py-2 text-right tabular-nums";
  const head = "px-4 py-2 text-right font-bold";
  return (
    <section aria-labelledby="pages-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="pages-heading" className="font-bold">
          画面ごと
        </h3>
        {sorts.length > 0 && (
          <div role="group" aria-label="並べ方" className="flex flex-wrap gap-2">
            {sorts.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={sort === o.id}
                onClick={() => setSort(o.id)}
                className={`btn min-h-11 px-3 text-sm ${sort === o.id ? "btn-ink" : "btn-outline"}`}
              >
                {o.label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="card overflow-x-auto">
        <table className={`w-full text-sm ${hasBehavior ? "min-w-[48rem]" : "min-w-[24rem]"}`}>
          <thead className="border-b border-gray-200 text-left text-gray-600">
            <tr>
              <th scope="col" className="px-4 py-2 font-bold">
                画面
              </th>
              {hasBehavior && (
                <>
                  <th scope="col" className={head}>
                    セッション
                  </th>
                  <th scope="col" className={head}>
                    平均滞在
                  </th>
                  <th scope="col" className={head}>
                    平均スクロール
                  </th>
                  <th scope="col" className={head}>
                    離脱率
                  </th>
                  <th scope="col" className={head}>
                    エラー
                  </th>
                </>
              )}
              <th scope="col" className={head}>
                付箋
              </th>
              <th scope="col" className={head}>
                直した
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.path} className="border-b border-gray-100 last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  {hasBehavior && r.page ? (
                    <button
                      type="button"
                      onClick={() => onPickPath(r.path)}
                      className="link min-h-11 break-all text-left font-mono text-xs"
                    >
                      {r.path}
                      <span className="sr-only">のヒートマップを見る</span>
                    </button>
                  ) : (
                    <span className="inline-flex min-h-11 items-center break-all font-mono text-xs">
                      {r.path === "" ? screenName(r.path) : r.path}
                    </span>
                  )}
                </th>
                {hasBehavior && (
                  <>
                    <td className={num}>{r.page ? r.page.sessions : "—"}</td>
                    <td className={num}>
                      {r.page ? formatDuration(r.page.avg_duration_sec) : "—"}
                    </td>
                    <td className={num}>
                      {r.page?.avg_scroll_depth == null ? "—" : `${r.page.avg_scroll_depth}%`}
                    </td>
                    <td className={num}>{r.page ? percent(r.page.exit_rate) : "—"}</td>
                    <td
                      className={`${num} ${r.page && r.page.errors > 0 ? "font-bold text-danger" : ""}`}
                    >
                      {r.page ? r.page.errors : "—"}
                    </td>
                  </>
                )}
                <td className={`${num} ${r.pins > 0 ? "font-bold" : ""}`}>{r.pins}</td>
                <td className={num}>{r.pins > 0 ? `${r.fixed}/${r.pins}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-hint text-gray-600">
        {hasBehavior
          ? "離脱率は、その画面を最後に作品を閉じた割合です。付箋は、その画面に貼られた付箋の枚数です。画面の名前を押すと、下のヒートマップがその画面になります。"
          : "その画面に貼られた付箋の枚数と、そのうち直した枚数です。付箋が多い画面ほど、使った人が引っかかっています。"}
      </p>
    </section>
  );
}

function Funnel({ funnel }: { funnel: Insights["funnel"] }) {
  if (funnel.length < 2) return null;
  const first = Math.max(1, funnel[0].sessions);
  return (
    <section aria-labelledby="funnel-heading" className="flex flex-col gap-3">
      <h3 id="funnel-heading" className="font-bold">
        どこまで進んだか
      </h3>
      <ol className="card flex flex-col gap-3 p-4">
        {funnel.map((f, i) => {
          const prev = i === 0 ? null : funnel[i - 1].sessions;
          return (
            <li key={f.path} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <code className="break-all text-xs">{f.path}</code>
                <span className="shrink-0 tabular-nums">
                  {f.sessions}
                  {prev !== null && prev > 0 && (
                    <span className="text-gray-600">
                      （前の画面から{percent(f.sessions / prev)}）
                    </span>
                  )}
                </span>
              </div>
              <div className="h-2 rounded-full bg-gray-100" aria-hidden="true">
                <div
                  className="h-2 rounded-full bg-brand"
                  style={{ width: `${(f.sessions / first) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="text-hint text-gray-600">
        よく見られた画面を順に並べ、前の画面をすべて見た人のうち、その画面も見た数です。
      </p>
    </section>
  );
}

function DeadClicks({ items }: { items: Insights["dead_clicks"] }) {
  return (
    <section aria-labelledby="dead-heading" className="flex flex-col gap-3">
      <h3 id="dead-heading" className="font-bold">
        押しても反応がなさそうな場所
      </h3>
      {items.length === 0 ? (
        <p className="card p-4 text-sm">見つかりませんでした。</p>
      ) : (
        <ul className="card flex flex-col divide-y divide-gray-100">
          {items.map((d) => (
            <li
              key={`${d.path} ${d.selector}`}
              className="flex items-baseline justify-between gap-3 p-4 text-sm"
            >
              <span className="min-w-0">
                <code className="block break-all text-xs text-gray-700">{d.path}</code>
                <code className="block break-all font-mono text-xs">{d.selector}</code>
              </span>
              <span className="shrink-0 tabular-nums">{d.sessions}セッション</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-hint text-gray-600">
        同じ場所を3回以上押しても、10秒のうちに画面が変わらなかったものです。ボタンが効いていないか、押せそうに見えるだけかもしれません。
      </p>
    </section>
  );
}

function Heatmap({
  data,
  device,
  onDevice,
  onPickPath,
}: {
  data: Insights;
  device: HeatmapDevice;
  onDevice: (d: HeatmapDevice) => void;
  onPickPath: (p: string) => void;
}) {
  const h = data.heatmap;
  if (!h) return null;
  const max = Math.max(1, ...h.cells.map((c) => c[2]));
  const byCell = new Map(h.cells.map(([x, y, n]) => [`${x},${y}`, n]));
  const top = h.cells.reduce<[number, number, number] | null>(
    (best, c) => (best === null || c[2] > best[2] ? c : best),
    null,
  );
  return (
    <section aria-labelledby="heat-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h3 id="heat-heading" className="font-bold">
          よく押された場所
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-bold">
            画面
            <select
              className="field min-w-48 font-mono text-xs"
              value={h.path}
              onChange={(e) => onPickPath(e.target.value)}
            >
              {data.pages.map((p) => (
                <option key={p.path} value={p.path}>
                  {p.path}
                </option>
              ))}
            </select>
          </label>
          <div role="group" aria-label="端末" className="flex gap-2">
            {(["pc", "mobile"] as const).map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={device === d}
                onClick={() => onDevice(d)}
                className={`btn min-h-11 px-4 text-sm ${device === d ? "btn-ink" : "btn-outline"}`}
              >
                {d === "pc" ? "PC" : "スマホ"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p aria-live="polite" className="text-sm">
        {h.clicks === 0
          ? "この画面と端末では、まだクリックの記録がありません。"
          : `クリック${h.clicks}回。いちばん多いのは画面の${placeWords(top![0], top![1], h.grid)}（${top![2]}回）です。`}
      </p>
      <div className="flex justify-center rounded-lg bg-gray-100 p-3">
        <div
          aria-hidden="true"
          className="grid w-full border border-gray-300 bg-white"
          style={{
            gridTemplateColumns: `repeat(${h.grid}, 1fr)`,
            aspectRatio: device === "pc" ? "16 / 10" : "9 / 16",
            maxWidth: device === "pc" ? "48rem" : "18rem",
          }}
        >
          {Array.from({ length: h.grid * h.grid }, (_, i) => {
            const x = i % h.grid;
            const y = Math.floor(i / h.grid);
            const n = byCell.get(`${x},${y}`) ?? 0;
            return (
              <div
                key={i}
                title={n > 0 ? `${placeWords(x, y, h.grid)}：${n}回` : undefined}
                className="bg-brand"
                style={{ opacity: n === 0 ? 0 : 0.15 + 0.85 * (n / max) }}
              />
            );
          })}
        </div>
      </div>
      <p className="text-hint text-gray-600">
        画面を縦横{h.grid}
        マスに分けて、見えている範囲のどこが押されたかを色の濃さで出しています。濃いほど多く押されています。
      </p>
    </section>
  );
}
