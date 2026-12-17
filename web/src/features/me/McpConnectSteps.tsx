import { CopyButton } from "../../components/CopyButton";

/** 手元のパソコンの中のURLか。claude.ai、ChatGPT、Geminiは、インターネットに公開されたURLにしかつなげない */
const isLocalHost = (host: string) =>
  host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");

/** URLを貼るだけでつなげるAI。どれも貼ったあと、ブラウザで許可の画面（S-12b）が開く */
const apps = [
  {
    id: "claude",
    name: "Claude（claude.ai、Claude Desktop）",
    steps: "設定のコネクターで、カスタムコネクターを追加し、URLを貼ります。",
    note: null,
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    steps:
      "設定のアプリ（コネクター）で、自分のMCPサーバーを足し、URLを貼ります。認証はOAuthを選びます。",
    note: "プランによっては使えないことや、先に開発者モードをオンにする必要があることがあります。",
  },
  {
    id: "gemini",
    name: "Gemini",
    steps:
      "ブラウザのGeminiで、設定のコネクター（接続済みのアプリ）から「＋カスタム」を選び、URLを貼ります。",
    note: "個人のGoogleアカウントで使えます。大学のアカウントでは使えないことがあります。国や言語によっては、まだ出ていないことがあります。",
  },
] as const;

/** AIとつなぐ手順。マイページと、ダッシュボードの改善タブで使う（docs/07_ai.md の9.6、9.7） */
export function McpConnectSteps() {
  const url = `${window.location.origin}/api/mcp`;
  const claudeCommand = `claude mcp add --transport http gakunai-feedback ${url}`;
  const geminiCommand = `gemini mcp add --transport http gakunai-feedback ${url}`;

  return (
    <div className="flex flex-col gap-4">
      <p>
        使っているAIの設定に、次のURLを貼ります。ブラウザでこのサイトの許可の画面が開くので、「許可する」を押すと、つながります。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="max-w-full overflow-x-auto whitespace-nowrap rounded bg-ink px-4 py-3 text-sm text-white">
          {url}
        </code>
        <CopyButton text={url} label="URLをコピー" />
      </div>
      {isLocalHost(window.location.hostname) && (
        <p className="note text-sm">
          このURLはこのパソコンの中のものなので、claude.ai、ChatGPT、Geminiからはつなげません。公開したサイトで試してください。
        </p>
      )}
      <ul className="card divide-y divide-gray-200" aria-label="どこに貼るか">
        {apps.map((a) => (
          <li key={a.id} className="flex flex-col gap-1 px-5 py-4">
            <h3 className="font-bold">{a.name}</h3>
            <p>{a.steps}</p>
            {a.note && <p className="text-hint text-gray-600">{a.note}</p>}
          </li>
        ))}
      </ul>
      <details>
        <summary className="min-h-11 cursor-pointer content-center font-bold">
          ターミナルを使う人へ（Claude Code、Gemini CLI）
        </summary>
        <div className="mt-2 flex flex-col gap-4">
          <TerminalStep
            name="Claude Code"
            command={claudeCommand}
            after="Claudeの中で/mcpを開くと、ブラウザで許可の画面が開きます。"
          />
          <TerminalStep
            name="Gemini CLI"
            command={geminiCommand}
            after="Geminiの中で/mcp auth gakunai-feedbackを入れると、ブラウザで許可の画面が開きます。"
          />
        </div>
      </details>
      <p className="text-hint text-gray-600">
        どのAIからつないでも、できることは同じです。レビューは、自分が読めるものだけが渡ります。
      </p>
    </div>
  );
}

function TerminalStep({ name, command, after }: { name: string; command: string; after: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-bold">{name}</h3>
      <p>次の1行を端末で動かします。{after}</p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="max-w-full overflow-x-auto whitespace-nowrap rounded bg-ink px-4 py-3 text-sm text-white">
          {command}
        </code>
        <CopyButton text={command} label={`${name}のコマンドをコピー`} />
      </div>
    </section>
  );
}
