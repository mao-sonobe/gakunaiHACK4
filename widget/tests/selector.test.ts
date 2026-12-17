import { beforeEach, describe, expect, it } from "vitest";
import { selectorFor } from "../src/review/selector";

beforeEach(() => (document.body.innerHTML = ""));

describe("selectorFor", () => {
  it("意味のあるidがあればそこで止める", () => {
    document.body.innerHTML = `<main id="app"><form><button class="primary">送信</button></form></main>`;
    expect(selectorFor(document.querySelector("button")!)).toBe("#app > form > button.primary");
  });
  it("ランダムに見えるidと自動生成のクラスは使わない", () => {
    document.body.innerHTML = `<div id="r12345"><a class="css-1x2y3z link">a</a></div>`;
    expect(selectorFor(document.querySelector("a")!)).toBe("div > a.link");
  });
  it("data-testidを使う", () => {
    document.body.innerHTML = `<section><button data-testid="save">保存</button></section>`;
    expect(selectorFor(document.querySelector("button")!)).toBe('section > button[data-testid="save"]');
  });
  it("属性の値に引用符、\\、改行があっても、そのセレクターで見つかる", () => {
    const button = document.createElement("button");
    button.setAttribute("aria-label", 'C:\\temp "a"\n次');
    document.body.append(button);
    expect(document.querySelector(selectorFor(button))).toBe(button);
  });
  it("同じタグが並ぶときはnth-of-typeを付ける", () => {
    document.body.innerHTML = `<ul><li>1</li><li>2</li><li>3</li></ul>`;
    const sel = selectorFor(document.querySelectorAll("li")[1]);
    expect(sel).toBe("ul > li:nth-of-type(2)");
    expect(document.querySelector(sel)?.textContent).toBe("2");
  });
  it("5階層までにとどめる", () => {
    document.body.innerHTML = `<div><div><div><div><div><div><span>x</span></div></div></div></div></div></div>`;
    expect(selectorFor(document.querySelector("span")!).split(" > ").length).toBe(5);
  });
});
