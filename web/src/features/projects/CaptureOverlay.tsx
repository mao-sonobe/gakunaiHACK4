import { useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { frameUrl } from "../overlay/frame";
import { canCaptureHere, captureHere, captureOtherTab, type CaptureResult } from "./captureTab";

/**
 * 「作品の画面を撮る」を押すと開く画面（docs/05_screens.md の S-06「作品の画面を撮る」）。
 * ふだんは、この画面の上に作品を出して、そのまま撮る。タブを移ったり選んだりしない。
 * 枠に出せない作品だけ、作品を新しいタブで開き、タブの一覧から選んでもらう
 */
export function CaptureOverlay({
  url,
  onDone,
  onClose,
}: {
  url: string;
  onDone: (file: File) => void;
  onClose: () => void;
}) {
  const src = frameUrl(url);
  const [mode, setMode] = useState<"here" | "other">(
    src !== null && canCaptureHere() ? "here" : "other",
  );
  const frame = useRef<HTMLIFrameElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const finish = (got: CaptureResult) => {
    setBusy(false);
    if (got.file) onDone(got.file);
    else setError(got.error);
  };

  const takeHere = async () => {
    setError(null);
    setBusy(true);
    finish(
      await captureHere(() => frame.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 0, 0)),
    );
  };

  const takeOther = async () => {
    setError(null);
    setBusy(true);
    finish(await captureOtherTab());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-heading"
      className="fixed inset-0 z-50 flex flex-col bg-gray-100"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-gray-200 bg-white px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id="capture-heading" className="font-black">
            作品の画面を撮る
          </h2>
          <p className="text-hint text-gray-600" aria-live="polite">
            {busy
              ? "撮っています"
              : mode === "here"
                ? "下に映っている画面をサムネイルにします。「撮る」を押し、ブラウザに聞かれたら「共有」を選んでください。"
                : "作品を新しいタブで開いてから、ここに戻って「タブを選んで撮る」を押してください。一覧で作品のタブを選ぶと、この画面に戻ってきます。"}
          </p>
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {mode === "here" ? (
            <button
              type="button"
              className="btn btn-ink min-h-11"
              disabled={busy}
              onClick={() => void takeHere()}
            >
              撮る
            </button>
          ) : (
            <>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline min-h-11 gap-1"
              >
                作品を開く（新しいタブ）
                <Icon name="external" size={14} />
              </a>
              <button
                type="button"
                className="btn btn-ink min-h-11"
                disabled={busy}
                onClick={() => void takeOther()}
              >
                タブを選んで撮る
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-outline min-h-11"
            disabled={busy}
            onClick={onClose}
            autoFocus
          >
            やめる
          </button>
        </div>
      </div>
      {mode === "here" && src !== null ? (
        <>
          <iframe
            ref={frame}
            src={src}
            title="作品の画面"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads"
            className="min-h-0 w-full flex-1 border-0 bg-white"
          />
          <p className="border-t border-gray-200 bg-white px-4 py-2 text-hint text-gray-600">
            作品が映らないときは、
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => {
                setError(null);
                setMode("other");
              }}
            >
              別のタブで開いて撮る
            </button>
          </p>
        </>
      ) : (
        <div className="flex flex-1 items-center justify-center p-6 text-center text-gray-600">
          この作品は、別のタブで開いて撮ります。
        </div>
      )}
    </div>
  );
}
