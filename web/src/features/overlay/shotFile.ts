/**
 * レビュアーが選んだスクリーンショットを、送れる形にする（docs/05_screens.md の S-19「枠に出せない作品の写真」）。
 * 幅を上限まで縮めてJPEGにする。大きすぎるときは画質を下げて作り直す。
 * JPEGに描き直すので、撮った場所などのメタデータはブラウザの中で落ちる（サーバーでも読み直す）
 */

export interface ShotLimits {
  /** 幅の上限（px）。GET /reviews/{id} の rules.shot_max_width */
  maxWidth: number;
  /** 大きさの上限（バイト）。rules.shot_max_bytes */
  maxBytes: number;
}

export interface PreparedShot {
  blob: Blob;
  /** 送る写真の大きさ。付箋の viewport にする */
  width: number;
  height: number;
  /** 画面に出すためのURL。使い終わったら URL.revokeObjectURL で放す */
  url: string;
}

export class ShotTooLargeError extends Error {}
export class ShotUnreadableError extends Error {}

/** 試す画質。上から順に、上限に収まるまで下げる */
const QUALITIES = [0.85, 0.7, 0.55, 0.4];

/** 寸法だけを先に決める（テストしやすいよう分けておく） */
export function fitWidth(
  w: number,
  h: number,
  maxWidth: number,
): { width: number; height: number } {
  if (w <= maxWidth) return { width: w, height: h };
  return { width: maxWidth, height: Math.max(1, Math.round((h * maxWidth) / w)) };
}

async function decode(file: Blob): Promise<{ draw: CanvasImageSource; w: number; h: number }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file);
      return { draw: bmp, w: bmp.width, h: bmp.height };
    } catch {
      // HEICなど、読めない形のときは下の方法も試す
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { draw: img, w: img.naturalWidth, h: img.naturalHeight };
  } catch {
    throw new ShotUnreadableError("この写真は読めませんでした");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

export async function prepareShot(file: Blob, limits: ShotLimits): Promise<PreparedShot> {
  if (!file.type.startsWith("image/")) throw new ShotUnreadableError("画像を選んでください");
  const { draw, w, h } = await decode(file);
  if (!w || !h) throw new ShotUnreadableError("この写真は読めませんでした");
  const size = fitWidth(w, h, limits.maxWidth);
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ShotUnreadableError("この写真は読めませんでした");
  // JPEGは透明を持てないので、透明なPNGが黒くならないよう白を敷く
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.drawImage(draw, 0, 0, size.width, size.height);
  for (const q of QUALITIES) {
    const blob = await toBlob(canvas, q);
    if (blob && blob.size <= limits.maxBytes) {
      return { blob, ...size, url: URL.createObjectURL(blob) };
    }
  }
  throw new ShotTooLargeError("写真が大きすぎます");
}
