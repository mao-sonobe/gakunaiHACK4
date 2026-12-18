import { useCallback, useEffect, useState } from "react";

// 型の定義にまだない、getDisplayMedia の指定（Chrome系）
type TabOptions = DisplayMediaStreamOptions & {
  preferCurrentTab?: boolean;
  selfBrowserSurface?: "include" | "exclude";
  surfaceSwitching?: "include" | "exclude";
  monitorTypeSurfaces?: "include" | "exclude";
};

const MAX_WIDTH = 1280;

export interface Frame {
  /** 止めた画面の写真。作れなかったときはnull（写真なしで付箋を残す） */
  shot: Blob | null;
  /** 写真を小窓に出すためのURL。使い終わったら revoke する */
  url: string | null;
  width: number;
  height: number;
}

/**
 * 作品のタブを共有してもらい、その画面を小窓に映す。
 * 映った画面はどこにも送らず、付箋を貼るときに止めた1枚だけを写真にする。
 * タブ以外（ウィンドウや画面全体）が選ばれたら、ほかのアプリが映らないようすぐ止める
 */
export function useWorkTab() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    setStream((s) => {
      s?.getTracks().forEach((t) => t.stop());
      return null;
    });
  }, []);
  useEffect(() => () => stream?.getTracks().forEach((t) => t.stop()), [stream]);

  /**
   * 共有を選ぶ画面を出す。host には小窓を渡す。プラットフォームのタブから呼ぶと、選ぶ画面が
   * プラットフォームのタブに出て、開いたばかりの作品のタブの裏に隠れてしまうため
   */
  const start = async (host: Window = window) => {
    setError(null);
    const media = host.navigator.mediaDevices ?? navigator.mediaDevices;
    let next: MediaStream;
    try {
      next = await media.getDisplayMedia({
        video: { displaySurface: "browser" },
        audio: false,
        preferCurrentTab: false,
        selfBrowserSurface: "exclude",
        surfaceSwitching: "include",
        monitorTypeSurfaces: "exclude",
      } as TabOptions);
    } catch (e) {
      // 自分で取りやめたとき（NotAllowedError）は、何も言わない
      if (!(e instanceof DOMException && e.name === "NotAllowedError")) {
        setError("共有できませんでした。上のボタンから、もう一度選んでください");
      }
      return;
    }
    const track = next.getVideoTracks()[0];
    if (track?.getSettings().displaySurface !== "browser") {
      next.getTracks().forEach((t) => t.stop());
      setError("作品のタブを選んでください。ウィンドウや画面全体は共有しません");
      return;
    }
    track.addEventListener("ended", stop);
    setStream(next);
  };

  /** 映っている画面を止めて、写真にする */
  const freeze = async (video: HTMLVideoElement): Promise<Frame> => {
    const box = video.getBoundingClientRect();
    const width = video.videoWidth || Math.round(box.width);
    const height = video.videoHeight || Math.round(box.height);
    const out = Math.min(MAX_WIDTH, width);
    const canvas = video.ownerDocument.createElement("canvas");
    canvas.width = out;
    canvas.height = Math.round((out * height) / Math.max(1, width));
    const ctx = width > 0 ? canvas.getContext("2d") : null;
    if (!ctx) return { shot: null, url: null, width, height };
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const shot = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.7));
    return { shot, url: shot ? URL.createObjectURL(shot) : null, width, height };
  };

  return { stream, error, start, stop, freeze };
}
