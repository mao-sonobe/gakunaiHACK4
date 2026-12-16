import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueue, SESSION_MAX, type BehaviorEvent } from "../src/tracker/queue";

const ev = (i: number): BehaviorEvent => ({ t: "pageview", path: `/${i}`, at: i });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("queue", () => {
  it("20件たまったらすぐ送る", async () => {
    const sent: BehaviorEvent[][] = [];
    const q = createQueue(async (e) => { sent.push(e); });
    for (let i = 0; i < 20; i++) q.push(ev(i));
    await vi.runAllTimersAsync();
    expect(sent.map((b) => b.length)).toEqual([20]);
  });
  it("少ないときは5秒後にまとめて送る", async () => {
    const sent: BehaviorEvent[][] = [];
    const q = createQueue(async (e) => { sent.push(e); });
    q.push(ev(1));
    q.push(ev(2));
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    expect(sent.map((b) => b.length)).toEqual([2]);
  });
  it("1セッション500件を超えたら記録しない", () => {
    const q = createQueue(async () => {}, SESSION_MAX - 1);
    q.push(ev(1));
    q.push(ev(2));
    expect(q.size()).toBe(1);
  });
  it("送信に失敗したら1回だけ送り直して、だめなら捨てる", async () => {
    let calls = 0;
    const q = createQueue(async () => { calls++; throw new Error("x"); });
    q.push(ev(1));
    await q.flush();
    expect(calls).toBe(2);
    expect(q.size()).toBe(0);
  });
});
