// 型の定義にまだない、Chrome系のPC版だけの機能（Document Picture-in-Picture）
interface PipApi {
  requestWindow(options: { width: number; height: number }): Promise<Window>;
}
type PipHost = Window & { documentPictureInPicture?: PipApi };

const SIZE = { width: 420, height: 760 };

/**
 * レビューの小窓を使えるか。使えるのはChromeとEdgeのPC版だけで、
 * そこでは作品のタブを選んで共有することもできる（docs/06_widget.md の1.1）
 */
export function canUseMiniWindow(): boolean {
  return typeof (window as PipHost).documentPictureInPicture?.requestWindow === "function";
}

/**
 * ほかの画面の上に浮かぶ小窓を開き、この画面のスタイルを写す。
 * 押したときにしか開けないので、ボタンを押したところから呼ぶ
 */
export async function openMiniWindow(): Promise<Window> {
  const api = (window as PipHost).documentPictureInPicture;
  if (!api) throw new Error("この小窓は使えません");
  const pip = await api.requestWindow(SIZE);
  document.head
    .querySelectorAll('link[rel="stylesheet"], style')
    .forEach((node) => pip.document.head.appendChild(node.cloneNode(true)));
  pip.document.documentElement.lang = "ja";
  pip.document.title = "レビュー";
  pip.document.body.className = "bg-white font-sans leading-body text-ink";
  return pip;
}
