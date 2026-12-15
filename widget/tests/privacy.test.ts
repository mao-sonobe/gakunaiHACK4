import { describe, expect, it } from "vitest";
import { isIgnored, isTextEntry } from "../src/util/privacy";

describe("privacy", () => {
  it("入力欄の中身は撮らない対象", () => {
    document.body.innerHTML = `<input type="password"><input type="text"><input type="checkbox"><textarea></textarea>`;
    const [pw, text, check, ta] = Array.from(document.body.children);
    expect(isTextEntry(pw)).toBe(true);
    expect(isTextEntry(text)).toBe(true);
    expect(isTextEntry(check)).toBe(false);
    expect(isTextEntry(ta)).toBe(true);
  });
  it("data-fbp-ignore の子孫も対象", () => {
    document.body.innerHTML = `<div data-fbp-ignore><p><span>個人情報</span></p></div>`;
    expect(isIgnored(document.querySelector("span"))).toBe(true);
  });
});
