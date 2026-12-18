import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "../../components/Button";

/** 切り抜く枠の大きさ（画面のpx）と、送る画像の大きさ（docs/04_api.md：256pxのJPEG） */
const FRAME = 240;
const OUTPUT = 256;
const STEP = 10;

/**
 * 選んだ画像を正方形に切り抜く。画像を枠いっぱいに広げ、ドラッグか矢印キーで見せる場所を動かす。
 * 「決める」で256pxのJPEGにして返す
 */
export function AvatarCropper({
  file,
  busy,
  onDecide,
  onCancel,
}: {
  file: File;
  busy: boolean;
  onDecide: (jpeg: Blob) => void;
  onCancel: () => void;
}) {
  // URLは効果の中で作って消す（StrictModeで2回付け外しされても、消したURLを使わないように）
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const img = useRef<HTMLImageElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const [failed, setFailed] = useState(false);

  // 短いほうの辺を枠に合わせる
  const scale = size ? FRAME / Math.min(size.w, size.h) : 1;
  const shown = size ? { w: size.w * scale, h: size.h * scale } : { w: FRAME, h: FRAME };
  const clamp = (x: number, y: number) => ({
    x: Math.min(0, Math.max(FRAME - shown.w, x)),
    y: Math.min(0, Math.max(FRAME - shown.h, y)),
  });

  const onLoad = () => {
    const el = img.current;
    if (!el) return;
    const s = FRAME / Math.min(el.naturalWidth, el.naturalHeight);
    setSize({ w: el.naturalWidth, h: el.naturalHeight });
    // はじめは真ん中を見せる
    setOffset({ x: (FRAME - el.naturalWidth * s) / 2, y: (FRAME - el.naturalHeight * s) / 2 });
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setOffset(clamp(d.ox + e.clientX - d.px, d.oy + e.clientY - d.py));
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const move: Record<string, [number, number]> = {
      ArrowLeft: [STEP, 0],
      ArrowRight: [-STEP, 0],
      ArrowUp: [0, STEP],
      ArrowDown: [0, -STEP],
    };
    const m = move[e.key];
    if (!m) return;
    e.preventDefault();
    setOffset(clamp(offset.x + m[0], offset.y + m[1]));
  };

  const decide = () => {
    const el = img.current;
    if (!el || !size) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setFailed(true);
      return;
    }
    // 透明な部分は白にする（JPEGは透明を持てない）
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    const side = FRAME / scale;
    ctx.drawImage(el, -offset.x / scale, -offset.y / scale, side, side, 0, 0, OUTPUT, OUTPUT);
    canvas.toBlob((b) => (b ? onDecide(b) : setFailed(true)), "image/jpeg", 0.9);
  };

  return (
    <div className="flex flex-col items-start gap-4">
      <p id="avatar-crop-help">ドラッグか矢印キーで、丸に入れる場所を動かしてください。</p>
      <div
        role="group"
        aria-label="切り抜く場所"
        aria-describedby="avatar-crop-help"
        tabIndex={0}
        className="relative cursor-grab touch-none overflow-hidden rounded-full border-2 border-ink active:cursor-grabbing"
        style={{ width: FRAME, height: FRAME }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={onKeyDown}
      >
        {url && (
          <img
            ref={img}
            src={url}
            alt=""
            draggable={false}
            onLoad={onLoad}
            onError={() => setFailed(true)}
            className="absolute max-w-none select-none"
            style={{ left: offset.x, top: offset.y, width: shown.w, height: shown.h }}
          />
        )}
      </div>
      {failed && (
        <p role="alert" className="text-danger">
          この画像は読み込めませんでした。別の画像を選んでください。
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={decide} disabled={busy || !size || failed}>
          {busy ? "送っています" : "決める"}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          やめる
        </Button>
      </div>
    </div>
  );
}
