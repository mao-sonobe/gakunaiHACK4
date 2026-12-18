// 作品の画面を撮ってサムネイルにする（docs/05_screens.md の S-06「作品の画面を撮る」）。
// 外のサービスには送らず、ブラウザの画面共有で作者が選んだタブを1枚だけ切り取る

const MAX_WIDTH = 1280;
const FAILED = "画面を撮れませんでした。画像を選んでください";

interface FrameGrabber {
  grabFrame(): Promise<ImageBitmap>;
}

/** 画面共有を使えるか（スマートフォンのブラウザなどは使えない） */
export function canCaptureTab(): boolean {
  return typeof navigator.mediaDevices?.getDisplayMedia === "function";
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

/**
 * ブラウザに共有するタブを聞き、選ばれたタブを1枚撮って JPEG のファイルにする。
 * 押してすぐ（ユーザーの操作の中で）呼ぶ。取りやめたときは cancelled
 */
export async function captureTab(): Promise<{
  file: File | null;
  error: string | null;
  cancelled?: boolean;
}> {
  if (!canCaptureTab()) return { file: null, error: null };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "browser" },
      audio: false,
      // この画面（登録のフォーム）ではなく、作品のタブを選んでもらう
      selfBrowserSurface: "exclude",
      preferCurrentTab: false,
    } as DisplayMediaStreamOptions);
  } catch (e) {
    if (e instanceof DOMException && e.name === "NotAllowedError")
      return { file: null, error: null, cancelled: true };
    return { file: null, error: FAILED };
  }
  try {
    const got = await grab(stream);
    if (!got) return { file: null, error: FAILED };
    const scale = Math.min(1, MAX_WIDTH / got.width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(got.width * scale);
    canvas.height = Math.round(got.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return { file: null, error: FAILED };
    ctx.drawImage(got.image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob) return { file: null, error: FAILED };
    return { file: new File([blob], "screen.jpg", { type: "image/jpeg" }), error: null };
  } finally {
    // 1枚撮ったら、共有はすぐ止める
    stream.getTracks().forEach((t) => t.stop());
  }
}
