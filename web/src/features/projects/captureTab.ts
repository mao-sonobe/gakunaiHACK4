// 作品の画面を撮ってサムネイルにする（docs/05_screens.md の S-06「作品の画面を撮る」）。
// 外のサービスには送らず、ブラウザの画面共有で1枚だけ切り取る
import { canShareThisTab, shareThisTab } from "../overlay/useTabShot";

const MAX_WIDTH = 1280;
const FAILED = "画面を撮れませんでした。画像ファイルを選んでください";
/** 共有を始めてから、ブラウザの「共有しています」の表示で画面の大きさが落ち着くまで待つ */
const SETTLE_MS = 600;

export interface CaptureResult {
  file: File | null;
  error: string | null;
  /** 一覧やダイアログで取りやめた */
  cancelled?: boolean;
}

interface FrameGrabber {
  grabFrame(): Promise<ImageBitmap>;
}

type FocusController = { setFocusBehavior?: (b: string) => void };

/** 画面共有を使えるか（スマートフォンのブラウザなどは使えない） */
export function canCaptureTab(): boolean {
  return typeof navigator.mediaDevices?.getDisplayMedia === "function";
}

/** この画面の中に出した作品を撮れるか（このタブを共有できるブラウザだけ） */
export function canCaptureHere(): boolean {
  return canShareThisTab();
}

/** 共有している画面の、いまの1枚 */
async function grab(
  stream: MediaStream,
): Promise<{ image: CanvasImageSource; width: number; height: number } | null> {
  const track = stream.getVideoTracks()[0];
  const Capture = (window as { ImageCapture?: new (t: MediaStreamTrack) => FrameGrabber })
    .ImageCapture;
  if (track && Capture) {
    try {
      const bitmap = await new Capture(track).grabFrame();
      return { image: bitmap, width: bitmap.width, height: bitmap.height };
    } catch {
      // 下の video から撮る
    }
  }
  const video = document.createElement("video");
  video.muted = true;
  video.srcObject = stream;
  await video.play().catch(() => undefined);
  if (video.videoWidth === 0) {
    await new Promise((r) => {
      video.addEventListener("loadeddata", r, { once: true });
      setTimeout(r, 1500);
    });
  }
  return video.videoWidth > 0
    ? { image: video, width: video.videoWidth, height: video.videoHeight }
    : null;
}

/** 撮った1枚の一部を、幅1280pxまでの JPEG のファイルにする */
async function toFile(
  image: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
): Promise<File | null> {
  const scale = Math.min(1, MAX_WIDTH / sw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw * scale);
  canvas.height = Math.round(sh * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  return blob ? new File([blob], "screen.jpg", { type: "image/jpeg" }) : null;
}

/**
 * この画面に出した作品（area の範囲）を撮る。ブラウザが「このタブを共有」を聞くので、押してすぐ呼ぶ。
 * タブの移動や、どのタブかを選ぶ手間はない（S-19 で付箋に写真を付けるのと同じ仕組み）
 */
export async function captureHere(area: () => DOMRect): Promise<CaptureResult> {
  const got = await shareThisTab();
  if (!got.stream) {
    // 「このタブを選んでください」はそのまま伝え、ほかは撮れなかったことだけを伝える
    if (got.error?.includes("このタブ")) return { file: null, error: got.error };
    return got.error ? { file: null, error: FAILED } : { file: null, error: null, cancelled: true };
  }
  const stream = got.stream;
  try {
    await new Promise((r) => setTimeout(r, SETTLE_MS));
    const frame = await grab(stream);
    if (!frame) return { file: null, error: FAILED };
    const rect = area();
    const scale = frame.width / window.innerWidth;
    const file = await toFile(
      frame.image,
      rect.left * scale,
      rect.top * scale,
      rect.width * scale,
      rect.height * scale,
    );
    return file ? { file, error: null } : { file: null, error: FAILED };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

/**
 * 枠に出せない作品のとき。開いているタブの一覧から作品のタブを選んでもらい、1枚撮る。
 * 選んだら、ブラウザは作品のタブへ移らず、この画面に残る（Chrome の Conditional Focus）
 */
export async function captureOtherTab(): Promise<CaptureResult> {
  if (!canCaptureTab()) return { file: null, error: null };
  const Controller = (window as { CaptureController?: new () => FocusController })
    .CaptureController;
  const controller = Controller ? new Controller() : undefined;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "browser" },
      audio: false,
      // この画面（登録のフォーム）ではなく、作品のタブを選んでもらう
      selfBrowserSurface: "exclude",
      preferCurrentTab: false,
      controller,
    } as DisplayMediaStreamOptions);
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotAllowedError")
      return { file: null, error: null, cancelled: true };
    return { file: null, error: FAILED };
  }
  try {
    controller?.setFocusBehavior?.("focus-capturing-application");
  } catch {
    // 選んだタブへ移るブラウザでは、撮ったあとに戻ってもらう
  }
  window.focus();
  try {
    const frame = await grab(stream);
    if (!frame) return { file: null, error: FAILED };
    const file = await toFile(frame.image, 0, 0, frame.width, frame.height);
    return file ? { file, error: null } : { file: null, error: FAILED };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}
