import { CopyButton } from "../../components/CopyButton";

/** Claudeとつなぐ手順。マイページと、ダッシュボードの改善タブで使う（docs/07_ai.md の9.6） */
export function McpConnectSteps() {
  const url = `${window.location.origin}/api/mcp`;
  const command = `claude mcp add --transport http gakunai-feedback ${url}`;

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
    </div>
  );
}
