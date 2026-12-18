import { useEffect, useRef, useState } from "react";
import type { ProjectDetail, ThumbnailSource } from "../../api/types";
import { FieldNote } from "../../components/FieldNote";
import { Icon } from "../../components/Icon";
import { Thumbnail } from "../../components/Thumbnail";
import { fieldErrors, formMessage } from "../../lib/errors";
import { canCaptureTab, captureTab } from "./captureTab";
import { useThumbnail } from "./useThumbnail";

const ACCEPT = "image/jpeg,image/png,image/webp";
const AUTO = "撮るか選ばなければ、作品のページ、GitHub、READMEの画像から自動で取ります";

const fromLabels: Record<ThumbnailSource, string> = {
  upload: "撮った画面か、選んだ画像を使っています",
  og: "作品のページの画像（og:image）から取りました",
  github: "GitHubのSocial previewの画像から取りました",
  readme: "READMEの最初の画像から取りました",
};

/** 選んだファイルを、送る前に見せるためのURL */
function usePreview(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

interface Layout {
  slug: string;
  url: string | null;
  status: string;
  onPick: (file: File) => void;
  /** 送っている、探しているときの文。なければ止まっている */
  busy?: string;
  secondary?: { label: string; onClick: () => void };
  error?: string | null;
  /** 作品のURL。「作品の画面を撮る」の前に開いてもらうリンクにする */
  workUrl?: string;
}

function Frame({ slug, url, status, onPick, busy, secondary, error, workUrl }: Layout) {
  const input = useRef<HTMLInputElement>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  // 一覧で何も選ばなかったときは、作品のタブが開いていなかったかもしれないので、開く場所を出す
  const [cancelled, setCancelled] = useState(false);
  const canCapture = canCaptureTab();
  const shown = captureError ?? error;
  const disabled = busy !== undefined;
  return (
    <div className="flex flex-col gap-2">
      <span id="thumbnail-label" className="font-bold">
        サムネイル<FieldNote>任意</FieldNote>
      </span>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <Thumbnail
          slug={slug}
          url={url}
          kind="large"
          className="aspect-[765/430] w-full shrink-0 rounded-lg border border-gray-200 sm:w-64"
        />
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-gray-700" aria-live="polite">
            {busy ?? status}
          </p>
          <div className="flex flex-wrap gap-2">
            {canCapture && (
              <button
                type="button"
                className="btn btn-outline min-h-11"
                disabled={disabled}
                aria-describedby="thumbnail-capture-hint"
                onClick={async () => {
                  setCaptureError(null);
                  setCancelled(false);
                  const got = await captureTab();
                  if (got.error) setCaptureError(got.error);
                  if (got.cancelled) setCancelled(true);
                  if (got.file) onPick(got.file);
                }}
              >
                作品の画面を撮る
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline min-h-11"
              disabled={disabled}
              aria-describedby="thumbnail-label"
              onClick={() => input.current?.click()}
            >
              画像ファイルを選ぶ
            </button>
          </div>
          {canCapture && (
            <p id="thumbnail-capture-hint" className="text-hint text-gray-600">
              {cancelled && workUrl?.startsWith("https://") ? (
                <>
                  一覧に作品のタブがなければ、
                  <a
                    href={workUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="link inline-flex items-center gap-1"
                  >
                    作品を開いて
                    <Icon name="external" size={12} />
                  </a>
                  から、もう一度押してください。
                </>
              ) : (
                "押すと開いているタブの一覧が出ます。作品のタブを選ぶと、その画面を1枚撮ります。"
              )}
            </p>
          )}
          {secondary && (
            <button
              type="button"
              className="link min-h-11 text-sm"
              disabled={disabled}
              onClick={secondary.onClick}
            >
              {secondary.label}
            </button>
          )}
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="hidden"
            aria-label="サムネイルの画像"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onPick(file);
            }}
          />
          {shown && (
            <p role="alert" className="text-sm text-danger">
              {shown}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** 登録のとき（S-06）。作品ができてから送るので、ここでは選んだファイルを持っておくだけ */
export function NewThumbnailField({
  file,
  onChange,
  workUrl,
}: {
  file: File | null;
  onChange: (file: File | null) => void;
  workUrl?: string;
}) {
  const preview = usePreview(file);
  return (
    <Frame
      slug=""
      url={preview}
      status={file ? "この画像をサムネイルにします" : AUTO}
      onPick={onChange}
      workUrl={workUrl}
      secondary={file ? { label: "この画像を外す", onClick: () => onChange(null) } : undefined}
    />
  );
}

/** 編集のとき（S-06）。選ぶ、外す、取り直すは、その場でサーバーに送る */
export function ThumbnailField({ project }: { project: ProjectDetail }) {
  const { upload, remove, refresh } = useThumbnail(project.slug);
  const [tried, setTried] = useState(false);
  const source = project.thumbnail_source ?? null;
  const last = [upload, remove, refresh].find((m) => m.isError);
  const error = last ? (fieldErrors(last.error).image ?? formMessage(last.error)) : null;

  let status = source ? fromLabels[source] : `まだ画像がありません。${AUTO}`;
  if (!source && tried) status = "ページやREADMEに画像が見つかりませんでした";

  const reset = () => [upload, remove, refresh].forEach((m) => m.reset());
  return (
    <Frame
      slug={project.slug}
      url={project.thumbnail_url}
      status={status}
      workUrl={project.deploy_url}
      busy={
        upload.isPending
          ? "画像を送っています"
          : remove.isPending || refresh.isPending
            ? "画像を探しています"
            : undefined
      }
      error={error}
      onPick={(file) => {
        reset();
        upload.mutate(file);
      }}
      secondary={
        source === "upload"
          ? {
              label: "この画像を外す",
              onClick: () => {
                reset();
                remove.mutate(undefined, { onSuccess: () => setTried(true) });
              },
            }
          : {
              label: "自動で取り直す",
              onClick: () => {
                reset();
                refresh.mutate(undefined, { onSuccess: () => setTried(true) });
              },
            }
      }
    />
  );
}
