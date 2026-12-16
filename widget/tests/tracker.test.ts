import { describe, expect, it, vi } from "vitest";
import { createQueue, type BehaviorEvent } from "../src/tracker/queue";
import { startTracker } from "../src/tracker";

describe("tracker", () => {
  it("最初の表示と画面遷移を記録し、クエリとハッシュは取らない", () => {
    const got: BehaviorEvent[] = [];
    const q = createQueue(async () => {});
    const push = q.push;
    q.push = (e) => { got.push(e); push(e); };
    history.replaceState(null, "", "/start?secret=1");
    const stop = startTracker(q, null);
    history.pushState(null, "", "/register?email=a#top");
    stop();
    const views = got.filter((e) => e.t === "pageview").map((e) => e.path);
    expect(views).toEqual(["/start", "/register"]);
    expect(got.some((e) => e.t === "leave" && e.path === "/start")).toBe(true);
    expect(JSON.stringify(got)).not.toContain("secret");
  });
  it("タブを閉じるときのleaveは1回だけで、戻ったら数え直す", () => {
    vi.useFakeTimers();
    const got: BehaviorEvent[] = [];
    const q = createQueue(async () => {});
    q.push = (e) => { got.push(e); };
    const state = vi.spyOn(document, "visibilityState", "get");
    const stop = startTracker(q, null);
    const leaves = () => got.filter((e) => e.t === "leave") as Extract<BehaviorEvent, { t: "leave" }>[];

    vi.advanceTimersByTime(60000);
    state.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
    expect(leaves().map((e) => e.dur)).toEqual([60000]);

    vi.advanceTimersByTime(600000); // 隠れていた時間は数えない
    state.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(5000);
    window.dispatchEvent(new Event("pagehide"));
    expect(leaves().map((e) => e.dur)).toEqual([60000, 5000]);
    expect(got.filter((e) => e.t === "pageview")).toHaveLength(1);
    stop();
    state.mockRestore();
    vi.useRealTimers();
  });
  it("data-fbp-ignoreの中のクリックは取らない", () => {
    document.body.innerHTML = `<button id="ok">ok</button><div data-fbp-ignore><button id="ng">ng</button></div>`;
    const got: BehaviorEvent[] = [];
    const q = createQueue(async () => {});
    q.push = (e) => { got.push(e); };
    const stop = startTracker(q, null, { spa: false });
    for (const id of ["ok", "ng"]) {
      document.getElementById(id)!.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 10, clientY: 10 }) as PointerEvent);
    }
    stop();
    const clicks = got.filter((e) => e.t === "click") as Extract<BehaviorEvent, { t: "click" }>[];
    expect(clicks.map((c) => c.sel)).toEqual(["#ok"]);
  });
});
