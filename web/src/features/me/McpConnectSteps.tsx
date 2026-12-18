import { useState } from "react";
import { CopyButton } from "../../components/CopyButton";

/** 手元のパソコンの中のURLか。claude.ai、ChatGPT、Geminiは、インターネットに公開されたURLにしかつなげない */
export const isLocalHost = (host: string) =>
  host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");

type Terminal = { name: string; command: (url: string) => string; after: string };

/** URLを貼るだけでつなげるAI。どれも貼ったあと、ブラウザで許可の画面（S-12b）が開く */
export const mcpApps: {
  id: string;
  name: string;
  where: string;
  /** コネクターを足す設定の画面。登録のあとの画面（S-04c）で、URLをコピーしてから開く */
  settingsUrl: string;
  steps: string;
  note: string | null;
  terminal: Terminal | null;
}[] = [
  {
    id: "claude",
    name: "Claude",
    where: "claude.ai、Claude Desktop",
    settingsUrl: "https://claude.ai/settings/connectors",
    steps: "設定のコネクターで、カスタムコネクターを追加し、URLを貼ります。",
    note: null,
    terminal: {
      name: "Claude Code",
      command: (url) => `claude mcp add --transport http gakunai-feedback ${url}`,
      after: "Claudeの中で/mcpを開くと、ブラウザで許可の画面が開きます。",
    },
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    where: "chatgpt.com、ChatGPTのアプリ",
    settingsUrl: "https://chatgpt.com/#settings/Connectors",
    steps:
      "設定のアプリ（コネクター）で、自分のMCPサーバーを足し、URLを貼ります。認証はOAuthを選びます。",
    note: "プランによっては使えないことや、先に開発者モードをオンにする必要があることがあります。",
    terminal: null,
  },
  {
    id: "gemini",
    name: "Gemini",
    where: "ブラウザのGemini",
    settingsUrl: "https://gemini.google.com/",
    steps: "設定のコネクター（接続済みのアプリ）から「＋カスタム」を選び、URLを貼ります。",
    note: "個人のGoogleアカウントで使えます。大学のアカウントでは使えないことがあります。国や言語によっては、まだ出ていないことがあります。",
    terminal: {
      name: "Gemini CLI",
      command: (url) => `gemini mcp add --transport http gakunai-feedback ${url}`,
      after: "Geminiの中で/mcp auth gakunai-feedbackを入れると、ブラウザで許可の画面が開きます。",
    },
  },
];

/** AIとつなぐ手順。最初にAIを選び、そのAIでできることと貼り方を出す。マイページと、ダッシュボードの改善タブで使う（docs/07_ai.md の9.6、9.7） */
export function McpConnectSteps() {
  const [selected, setSelected] = useState<string | null>(null);
  const app = mcpApps.find((a) => a.id === selected) ?? null;
  const url = `${window.location.origin}/api/mcp`;

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label="つなぐAI" className="flex flex-wrap gap-2">
        {mcpApps.map((a) => (
          <button
            key={a.id}
            type="button"
            aria-pressed={selected === a.id}
            onClick={() => setSelected(a.id)}
            className={`btn min-h-11 px-5 ${selected === a.id ? "btn-ink" : "btn-outline"}`}
          >
            {a.name}
          </button>
        ))}
      </div>

      {app ? (
        <div className="card flex flex-col gap-5 p-5 sm:p-6">
          <section className="flex flex-col gap-2" aria-labelledby="mcp-can">
            <h3 id="mcp-can" className="font-bold">
              {app.name}でできること
            </h3>
            <ul className="flex list-disc flex-col gap-1 pl-6">
              <li>自分の作品と、読めるようになったレビューを読む</li>
              <li>自分の作品の使われ方の集計を見る</li>
              <li>レビューを待っている作品を探す</li>
            </ul>
            <p>
              レビューを書いたり、作品を変えたりはできません。つながなくても、作品を出す、使う、レビューを書く、読むことはこれまでどおりできます。
            </p>
          </section>

          <section className="flex flex-col gap-2" aria-labelledby="mcp-how">
            <h3 id="mcp-how" className="font-bold">
              つなぎ方（{app.where}）
            </h3>
            <p>{app.steps}</p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full overflow-x-auto whitespace-nowrap rounded bg-ink px-4 py-3 text-sm text-white">
                {url}
              </code>
              <CopyButton text={url} label="URLをコピー" />
            </div>
            <p>
              貼ると、ブラウザでこのサイトの許可の画面が開きます。「許可する」を押すと、つながります。
            </p>
            {app.note && <p className="text-hint text-gray-600">{app.note}</p>}
            {isLocalHost(window.location.hostname) && (
              <p className="note text-sm">
                このURLはこのパソコンの中のものなので、{app.name}
                のサイトやアプリからはつなげません。公開したサイトで試してください。
              </p>
            )}
          </section>

          {app.terminal && (
            <details>
              <summary className="min-h-11 cursor-pointer content-center font-bold">
                ターミナルを使う人へ（{app.terminal.name}）
              </summary>
              <TerminalStep url={url} terminal={app.terminal} />
            </details>
          )}
        </div>
      ) : (
        <p className="text-hint text-gray-600">使っているAIを選ぶと、つなぎ方が出ます。</p>
      )}
    </div>
  );
}

function TerminalStep({ url, terminal }: { url: string; terminal: Terminal }) {
  const command = terminal.command(url);
  return (
    <section className="mt-2 flex flex-col gap-2">
      <p>次の1行を端末で動かします。{terminal.after}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="max-w-full overflow-x-auto whitespace-nowrap rounded bg-ink px-4 py-3 text-sm text-white">
          {command}
        </code>
        <CopyButton text={command} label={`${terminal.name}のコマンドをコピー`} />
      </div>
    </section>
  );
}
