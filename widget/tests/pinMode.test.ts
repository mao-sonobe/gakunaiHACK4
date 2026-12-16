import { expect, it, vi } from "vitest";
import { startPinMode } from "../src/review/pinMode";

it("保存に失敗しても、書いたコメントは残る", async () => {
  document.body.innerHTML = "<button>作品</button>";
  const target = document.querySelector("button")!;
  document.elementFromPoint = () => target;
  const host = document.createElement("div");
  const layer = document.createElement("div");
  host.append(layer);
  document.body.append(host);
  const save = vi.fn().mockRejectedValueOnce(new Error("期限切れ")).mockResolvedValueOnce(undefined);
  const exit = startPinMode({ host, layer } as never, { nextNumber: () => 1, save, onExit: () => undefined });

  target.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
  const textarea = layer.querySelector("textarea")!;
  textarea.value = "ここが分かりにくい";
  const button = layer.querySelector<HTMLButtonElement>("button.primary")!;
  button.click();
  await vi.waitFor(() => expect(layer.querySelector(".err")!.textContent).toContain("期限切れ"));
  expect(textarea.value).toBe("ここが分かりにくい");
  expect(button.disabled).toBe(false);

  button.click();
  await vi.waitFor(() => expect(layer.querySelector("textarea")).toBeNull());
  expect(layer.querySelector(".dot")).not.toBeNull();
  exit();
});
