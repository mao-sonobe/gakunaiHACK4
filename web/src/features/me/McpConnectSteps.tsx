import { CopyButton } from "../../components/CopyButton";

/** 手元のパソコンの中のURLか。ChatGPTはインターネットに公開されたURLにしかつなげない */
const isLocalHost = (host: string) =>
  host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");

/** AIとつなぐ手順。マイページと、ダッシュボードの改善タブで使う（docs/07_ai.md の9.6、9.7） */
export function McpConnectSteps() {
  const url = `${window.location.origin}/api/mcp`;
  const command = `claude mcp add --transport http gakunai-feedback ${url}`;
  const geminiCommand = `gemini mcp add --transport http gakunai-feedback ${url}`;

  return (
    <div className="flex flex-col gap-3">
      <p>
        Claude
        Codeなら、次の1行を端末で動かし、Claudeの中で/mcpを開くとブラウザが開きます。ログインして許可すると、つながります。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="max-w-full overflow-x-auto whitespace-nowrap rounded bg-ink px-4 py-3 text-sm text-white">
          {command}
        </code>
        <CopyButton text={command} />
      </div>
      <p className="text-hint text-gray-600">
        claude.aiやClaude Desktopでは、カスタムコネクターに{url}を足します。
      </p>
      <details className="card p-4">
        <summary className="min-h-11 cursor-pointer content-center font-bold">
          ChatGPTやGemini CLIでつなぐ
        </summary>
        <div className="mt-3 flex flex-col gap-4">
          <section className="flex flex-col gap-2" aria-labelledby="mcp-chatgpt">
            <h3 id="mcp-chatgpt" className="font-bold">
              ChatGPT
            </h3>
            <p>
              設定のアプリ（コネクター）で、自分のMCPサーバーを足します。URLに{url}
              を入れ、認証はOAuthを選びます。開いた画面でログインして許可すると、つながります。
            </p>
            <p className="text-hint text-gray-600">
              プランによっては使えないことや、先に開発者モードをオンにする必要があることがあります。
              {isLocalHost(window.location.hostname) &&
                "ChatGPTはインターネットに公開されたURLにしかつなげないので、このパソコンの中のURLでは使えません。"}
            </p>
          </section>
          <section className="flex flex-col gap-2" aria-labelledby="mcp-gemini">
            <h3 id="mcp-gemini" className="font-bold">
              Gemini CLI
            </h3>
            <p>
              次の1行を端末で動かし、Geminiの中で/mcp auth
              gakunai-feedbackを入れるとブラウザが開きます。ログインして許可すると、つながります。
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="max-w-full overflow-x-auto whitespace-nowrap rounded bg-ink px-4 py-3 text-sm text-white">
                {geminiCommand}
              </code>
              <CopyButton text={geminiCommand} label="Geminiのコマンドをコピー" />
            </div>
          </section>
          <p className="text-hint text-gray-600">
            どのAIからつないでも、読めるものは同じです。レビューは、自分が読めるものだけが渡ります。
          </p>
        </div>
      </details>
    </div>
  );
}
