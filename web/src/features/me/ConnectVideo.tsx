import { useState } from "react";
import type { McpApp } from "./McpConnectSteps";

/** そのAIの画面で、許可するまでの操作を撮った動画の置き場所（docs/07_ai.md の9.7） */
export const connectVideoSrc = (id: string) => `/videos/connect-${id}.mp4`;

/**
 * そのAIの画面での操作（追加、接続、許可）は、文で指示せず動画で見せる（Figmaの案Aの下の書き込み）。
 * 動画がまだ置かれていない（読み込めない）ときは、代わりに文の手順を出す
 */
export function ConnectVideo({ app, url }: { app: McpApp; url: string }) {
  const [missing, setMissing] = useState(false);

  if (missing) {
    return (
      <ol className="flex flex-col gap-3" aria-label={`${app.name}の画面での操作`}>
        <li className="flex flex-col gap-1">
          <p className="text-sm font-bold">1. 開いた画面にURLを貼ります</p>
          <p className="text-sm">{app.steps}</p>
          <code className="block break-all rounded bg-gray-100 px-3 py-2 text-sm">{url}</code>
        </li>
        {app.connect && (
          <li className="note flex flex-col gap-1">
            <p className="text-sm font-bold">2. 最後に「{app.connect.button}」を押します</p>
            <p className="text-sm">{app.connect.text}</p>
          </li>
        )}
        <li className="flex flex-col gap-1">
          <p className="text-sm font-bold">
            {app.connect ? 3 : 2}. 許可の画面で「許可する」を押します
          </p>
          <p className="text-sm">
            このサイトの許可の画面が開きます。許可すると、ここに✓が付きます。
          </p>
        </li>
      </ol>
    );
  }

  return (
    <figure className="flex flex-col gap-1">
      <video
        src={connectVideoSrc(app.id)}
        controls
        muted
        playsInline
        preload="metadata"
        className="aspect-video w-full rounded border border-gray-200 bg-gray-100"
        aria-label={`${app.name}の画面で、許可するまでの操作の動画`}
        onError={() => setMissing(true)}
      />
      <figcaption className="text-hint text-gray-600">
        {app.name}の画面で、URLを貼って許可するまでの操作です。許可すると、ここに✓が付きます。
      </figcaption>
    </figure>
  );
}
