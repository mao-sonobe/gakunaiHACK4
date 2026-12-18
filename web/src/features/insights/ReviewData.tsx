import type { HeatmapDevice, InsightsReviews } from "../../api/types";
import { screenName } from "../reviews/VoiceBoard";
import { Daily, formatDuration, percent, placeWords } from "./DataTab";

/**
 * S-08 のデータタブの上の区切り「レビューから分かること」。
 * ウィジェットを入れていない作品でも、届いたレビューと付箋から数を出す（docs/05_screens.md、docs/10_analytics.md の2.1と6.1）
 */
export function ReviewData({
  data,
  onPickPath,
  device,
  onDevice,
}: {
  data: InsightsReviews;
  onPickPath: (p: string) => void;
  device: HeatmapDevice;
  onDevice: (d: HeatmapDevice) => void;
}) {
  return (
    <section aria-labelledby="review-data-heading" className="flex flex-col gap-8">
      <h3 id="review-data-heading" className="text-lg font-black">
        レビューから分かること
      </h3>
      {data.submitted === 0 && data.flow.started === 0 ? (
        <p className="note">この期間に届いたレビューはまだありません。</p>
      ) : (
        <>
          <Tiles data={data} />
          <div className="grid gap-8 lg:grid-cols-2">
            <Flow data={data} />
            <Timing timing={data.timing} />
          </div>
          <Daily
            title="日ごとに届いたレビュー"
            unit="件"
            items={data.daily.map((x) => ({ date: x.date, n: x.reviews }))}
          />
          <Screens screens={data.screens} onPickPath={onPickPath} />
          <PinMap data={data} device={device} onDevice={onDevice} onPickPath={onPickPath} />
          <p className="text-sm text-gray-600">
            届いたレビューと付箋から数えています。作品にウィジェットを入れていなくても出ます。まだ読めないレビューも数に入れますが、文や書いた人はここには出しません。
          </p>
        </>
      )}
    </section>
  );
}

function Tiles({ data }: { data: InsightsReviews }) {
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
function Flow({ data }: { data: InsightsReviews }) {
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

const timingLabel = (until: number | null, prev: number | null): string => {
  const m = (s: number) => formatDuration(s);
  if (until === null) return prev === null ? "すべて" : `${m(prev)}より後`;
  if (prev === null) return `${m(until)}以内`;
  // 「3分〜10分」は「3〜10分」と短くする
  if (prev % 60 === 0 && until % 60 === 0) return `${prev / 60}〜${until / 60}分`;
  return `${m(prev)}〜${m(until)}`;
};

/** 付箋が、レビューを始めてから何分後に貼られたか */
function Timing({ timing }: { timing: InsightsReviews["timing"] }) {
  if (timing.length === 0) return null;
  const max = Math.max(1, ...timing.map((t) => t.pins));
  const total = timing.reduce((a, t) => a + t.pins, 0);
  return (
    <section aria-labelledby="timing-heading" className="flex flex-col gap-3">
      <h3 id="timing-heading" className="font-bold">
        付箋が貼られたタイミング
      </h3>
      <ol className="card flex flex-col gap-3 p-4">
        {timing.map((t, i) => (
          <li key={i} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{timingLabel(t.until_sec, i === 0 ? null : timing[i - 1].until_sec)}</span>
              <span className="shrink-0 tabular-nums">
                {t.pins}枚
                {total > 0 && <span className="text-gray-600">（{percent(t.pins / total)}）</span>}
              </span>
            </div>
            <div className="h-2 rounded-full bg-gray-100" aria-hidden="true">
              <div
                className="h-2 rounded-full bg-brand"
                style={{ width: `${(t.pins / max) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ol>
      <p className="text-hint text-gray-600">
        レビューを始めてから付箋を貼るまでの時間です。早い付箋が多ければ、使い始めてすぐに引っかかっています。
      </p>
    </section>
  );
}

function Screens({
  screens,
  onPickPath,
}: {
  screens: InsightsReviews["screens"];
  onPickPath: (p: string) => void;
}) {
  if (screens.length === 0) return null;
  return (
    <section aria-labelledby="screens-heading" className="flex flex-col gap-3">
      <h3 id="screens-heading" className="font-bold">
        付箋が多い画面
      </h3>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead className="border-b border-gray-200 text-left text-gray-600">
            <tr>
              <th scope="col" className="px-4 py-2 font-bold">
                画面
              </th>
              <th scope="col" className="px-4 py-2 text-right font-bold">
                付箋
              </th>
              <th scope="col" className="px-4 py-2 text-right font-bold">
                書いた人
              </th>
              <th scope="col" className="px-4 py-2 text-right font-bold">
                直した
              </th>
            </tr>
          </thead>
          <tbody>
            {screens.map((s) => (
              <tr key={s.path} className="border-b border-gray-100 last:border-0">
                <th scope="row" className="px-4 py-2 text-left font-medium">
                  <button
                    type="button"
                    onClick={() => onPickPath(s.path)}
                    className="link min-h-11 break-all text-left font-mono text-xs"
                  >
                    {screenName(s.path)}
                    <span className="sr-only">の付箋の場所を見る</span>
                  </button>
                </th>
                <td className="px-4 py-2 text-right tabular-nums">{s.pins}枚</td>
                <td className="px-4 py-2 text-right tabular-nums">{s.reviewers}人</td>
                <td className="px-4 py-2 text-right tabular-nums">
                  {s.fixed}/{s.pins}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-hint text-gray-600">
        画面の名前を押すと、下の付箋の場所がその画面になります。
      </p>
    </section>
  );
}

/** 付箋が貼られた場所。付箋は数が少ないので、マスではなく点で出す（docs/10_analytics.md の6.1） */
function PinMap({
  data,
  device,
  onDevice,
  onPickPath,
}: {
  data: InsightsReviews;
  device: HeatmapDevice;
  onDevice: (d: HeatmapDevice) => void;
  onPickPath: (p: string) => void;
}) {
  const m = data.pin_map;
  if (!m) return null;
  // いちばん多い場所を、縦横3つに分けた言葉で言う
  const thirds = new Map<string, number>();
  for (const [x, y] of m.points) {
    const k = `${Math.min(2, Math.floor(x * 3))},${Math.min(2, Math.floor(y * 3))}`;
    thirds.set(k, (thirds.get(k) ?? 0) + 1);
  }
  const top = [...thirds.entries()].sort((a, b) => b[1] - a[1])[0];
  const [tx, ty] = top ? top[0].split(",").map(Number) : [0, 0];
  return (
    <section aria-labelledby="pinmap-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h3 id="pinmap-heading" className="font-bold">
          付箋が貼られた場所
        </h3>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-bold">
            画面
            <select
              className="field min-w-48 font-mono text-xs"
              value={m.path}
              onChange={(e) => onPickPath(e.target.value)}
            >
              {data.screens.map((s) => (
                <option key={s.path} value={s.path}>
                  {screenName(s.path)}
                </option>
              ))}
            </select>
          </label>
          <div role="group" aria-label="付箋の端末" className="flex gap-2">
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
        {m.pins === 0
          ? "この画面と端末では、まだ場所の分かる付箋がありません。"
          : `付箋${m.pins}枚。いちばん多いのは画面の${placeWords(tx, ty, 3)}（${top[1]}枚）です。`}
      </p>
      <div className="flex justify-center rounded-lg bg-gray-100 p-3">
        <div
          aria-hidden="true"
          className="relative w-full border border-gray-300 bg-white"
          style={{
            aspectRatio: device === "pc" ? "16 / 10" : "9 / 16",
            maxWidth: device === "pc" ? "48rem" : "18rem",
          }}
        >
          {m.points.map(([x, y], i) => (
            <span
              key={i}
              data-testid="pin-dot"
              className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand opacity-60 ring-2 ring-white"
              style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
            />
          ))}
        </div>
      </div>
      <p className="text-hint text-gray-600">
        付箋を貼ったときに見えていた範囲のどこに貼られたかを、点で出しています。点が重なって濃いところほど、多く貼られています。画面の写真は、レビューの一部なのでここには出しません。
      </p>
    </section>
  );
}
