import { afterEach, expect, it, vi } from "vitest";
import { deviceType } from "../src/util/device";

afterEach(() => vi.unstubAllGlobals());

const stub = (coarse: boolean, w: number, h: number) => {
  vi.stubGlobal("matchMedia", () => ({ matches: coarse }));
  vi.stubGlobal("screen", { width: w, height: h });
  vi.stubGlobal("innerWidth", w);
};

it("端末の種類を、タッチかどうかと大きさで分ける", () => {
  stub(true, 390, 844);
  expect(deviceType()).toBe("mobile");
  stub(true, 844, 390); // 横向きのスマートフォン
  expect(deviceType()).toBe("mobile");
  stub(true, 1024, 768);
  expect(deviceType()).toBe("tablet");
  stub(false, 1440, 900);
  expect(deviceType()).toBe("desktop");
});
