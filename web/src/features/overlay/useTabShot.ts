import { useCallback, useEffect, useRef, useState } from "react";

// 型の定義にまだない、Chrome系だけの機能（Capture Handle、このタブを先に選ばせる指定）
type TabMedia = MediaDevices & {
  setCaptureHandleConfig?: (c: { handle: string; permittedOrigins: string[] }) => void;
};
type TabTrack = MediaStreamTrack & { getCaptureHandle?: () => { handle?: string } | null };

const MAX_WIDTH = 1280;

/**
 * 枠の中の作品は、ほかのサイトなので、スクリプトでは写せない。
 * そこで、ブラウザの「このタブを共有」を使い、付箋を貼ったときの1枚だけを切り取る。
 * 別のタブや画面全体を写さないよう、このタブだと確かめられるブラウザ（Chrome、Edge）でだけ使う
 */
export function useTabShot() {
  const media = navigator.mediaDevices as TabMedia | undefined;
  const supported =
    typeof media?.getDisplayMedia === "function" &&
    typeof media.setCaptureHandleConfig === "function";
  const video = useRef<HTMLVideoElement | null>(null);
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    const stream = video.current?.srcObject as MediaStream | null | undefined;
    stream?.getTracks().forEach((t) => t.stop());
    video.current = null;
    setOn(false);
  }, []);
  useEffect(() => stop, [stop]);

  const start = async () => {
    if (!supported || !media) return;
    setError(null);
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
      if (!(e instanceof DOMException && e.name === "NotAllowedError")) {
        setError("写真を撮る準備ができませんでした。写真なしでも付箋は貼れます");
      }
      return;
    }
    const track = stream.getVideoTracks()[0] as TabTrack | undefined;
    if (track?.getCaptureHandle?.()?.handle !== handle) {
      stream.getTracks().forEach((t) => t.stop());
      setError("写真には、このタブを選んでください。ほかのタブや画面は写しません");
      return;
    }
    const el = document.createElement("video");
    el.muted = true;
    el.srcObject = stream;
    await el.play();
    track.addEventListener("ended", stop);
    video.current = el;
    setOn(true);
  };

  /** いまの画面から、枠の中だけを切り取る */
  const take = async (area: DOMRect): Promise<Blob | null> => {
    const el = video.current;
    if (!el || el.videoWidth === 0) return null;
    const scale = el.videoWidth / window.innerWidth;
    const width = Math.min(MAX_WIDTH, Math.round(area.width * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = Math.round((width * area.height) / area.width);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(
      el,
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
