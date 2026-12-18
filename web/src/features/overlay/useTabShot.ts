import { useCallback, useEffect, useRef, useState } from "react";

// 型の定義にまだない、Chrome系だけの機能（Capture Handle、このタブを先に選ばせる指定）
interface FrameGrabber {
  grabFrame(): Promise<ImageBitmap>;
}

type TabMedia = MediaDevices & {
  setCaptureHandleConfig?: (c: { handle: string; permittedOrigins: string[] }) => void;
};
type TabTrack = MediaStreamTrack & { getCaptureHandle?: () => { handle?: string } | null };

const MAX_WIDTH = 1280;

/** このタブを共有できるか（Chrome、Edgeなど。共有したのがこのタブだと確かめられるブラウザだけ） */
export function canShareThisTab(): boolean {
  const media = navigator.mediaDevices as TabMedia | undefined;
  return (
    typeof media?.getDisplayMedia === "function" &&
    typeof media.setCaptureHandleConfig === "function"
  );
}

/**
 * ブラウザの「このタブを共有」を出す。押してすぐ（ユーザーの操作の中で）呼ぶ。
 * 別のタブや画面全体が選ばれたら止める。取りやめたときと使えないときはnull
 */
export async function shareThisTab(): Promise<{
  stream: MediaStream | null;
  error: string | null;
}> {
  const media = navigator.mediaDevices as TabMedia | undefined;
  if (!canShareThisTab() || !media) return { stream: null, error: null };
  const handle = crypto.randomUUID();
  let stream: MediaStream;
  try {
    media.setCaptureHandleConfig?.({ handle, permittedOrigins: [location.origin] });
    stream = await media.getDisplayMedia({
      video: true,
      audio: false,
      preferCurrentTab: true,
    } as DisplayMediaStreamOptions);
  } catch (e) {
    // 自分で取りやめたとき（NotAllowedError）は、何も言わずに写真なしで続ける
    if (e instanceof DOMException && e.name === "NotAllowedError")
      return { stream: null, error: null };
    return { stream: null, error: "画面の写真は付けられませんでした。付箋はそのまま貼れます" };
  }
  const track = stream.getVideoTracks()[0] as TabTrack | undefined;
  if (track?.getCaptureHandle?.()?.handle !== handle) {
    stream.getTracks().forEach((t) => t.stop());
    return {
      stream: null,
      error: "写真には、このタブを選んでください。ほかのタブや画面は写しません",
    };
  }
  return { stream, error: null };
}

/**
 * 枠の中の作品は、ほかのサイトなので、スクリプトでは写せない。
 * そこで、ブラウザの「このタブを共有」を使い、付箋を貼ったときの1枚だけを切り取る。
 * 共有は、レビューを始めるボタンを押したときに済ませておく（initial）
 */
export function useTabShot(initial: MediaStream | null = null, initialError: string | null = null) {
  const supported = canShareThisTab();
  const video = useRef<HTMLVideoElement | null>(null);
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  const stop = useCallback(() => {
    const stream = video.current?.srcObject as MediaStream | null | undefined;
    stream?.getTracks().forEach((t) => t.stop());
    video.current = null;
    setOn(false);
  }, []);

  const adopt = useCallback(
    async (stream: MediaStream) => {
      const el = document.createElement("video");
      el.muted = true;
      el.srcObject = stream;
      stream.getVideoTracks()[0]?.addEventListener("ended", stop);
      video.current = el;
      setOn(true);
      await el.play().catch(() => undefined);
    },
    [stop],
  );

  useEffect(() => {
    if (initial) void adopt(initial);
    return stop;
  }, [initial, adopt, stop]);

  const start = async () => {
    setError(null);
    const got = await shareThisTab();
    setError(got.error);
    if (got.stream) await adopt(got.stream);
  };

  /** 映っている画面の、いまの1枚。ImageCaptureが使えれば、そこから直接とる */
  const frame = async (): Promise<{ image: CanvasImageSource; width: number } | null> => {
    const el = video.current;
    const stream = el?.srcObject as MediaStream | null | undefined;
    const track = stream?.getVideoTracks()[0];
    const Capture = (window as { ImageCapture?: new (t: MediaStreamTrack) => FrameGrabber })
      .ImageCapture;
    if (track && Capture) {
      try {
        const bitmap = await new Capture(track).grabFrame();
        return { image: bitmap, width: bitmap.width };
      } catch {
        // 下の video から撮る
      }
    }
    if (!el) return null;
    if (el.videoWidth === 0) {
      // まだ1枚も届いていなければ、少しだけ待つ
      await new Promise((r) => {
        el.addEventListener("loadeddata", r, { once: true });
        setTimeout(r, 1000);
      });
    }
    return el.videoWidth > 0 ? { image: el, width: el.videoWidth } : null;
  };

  /** いまの画面から、枠の中だけを切り取る。撮れなければnull */
  const take = async (area: DOMRect): Promise<Blob | null> => {
    const got = await frame();
    if (!got) return null;
    const scale = got.width / window.innerWidth;
    const width = Math.min(MAX_WIDTH, Math.round(area.width * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round((width * area.height) / area.width);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(
      got.image,
      area.left * scale,
      area.top * scale,
      area.width * scale,
      area.height * scale,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.7));
  };

  return { supported, on, error, start, stop, take };
}
