// 送信待ちのキュー（docs/06_widget.md の5.3）：5秒ごとか20件たまったら送る。1セッション500件まで。失敗したら1回だけ再送して捨てる
export type BehaviorEvent =
  | { t: "pageview"; path: string; at: number }
  | { t: "click"; path: string; sel: string; x: number; y: number; at: number }
  | { t: "scroll"; path: string; depth: number; at: number }
  | { t: "leave"; path: string; dur: number; at: number };

export type Sender = (events: BehaviorEvent[], beacon: boolean) => Promise<void>;

export const FLUSH_MS = 5000;
export const FLUSH_COUNT = 20;
export const SESSION_MAX = 500;
const BATCH_MAX = 50;

export function createQueue(send: Sender, sentSoFar = 0, onCount?: (n: number) => void) {
  let buf: BehaviorEvent[] = [];
  let total = sentSoFar;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = async (beacon = false) => {
    if (timer) { clearTimeout(timer); timer = null; }
    while (buf.length > 0) {
      const batch = buf.splice(0, BATCH_MAX);
      try {
        await send(batch, beacon);
      } catch {
        try { await send(batch, beacon); } catch { /* 2回目も失敗したら捨てる（作品を重くしない） */ }
      }
    }
  };
  const push = (e: BehaviorEvent) => {
    if (total >= SESSION_MAX) return;
    total++;
    onCount?.(total);
    buf.push(e);
    if (buf.length >= FLUSH_COUNT) void flush();
    else if (!timer) timer = setTimeout(() => void flush(), FLUSH_MS);
  };
  return { push, flush, size: () => buf.length };
}
export type Queue = ReturnType<typeof createQueue>;
