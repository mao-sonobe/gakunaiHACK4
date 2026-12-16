import { useState } from "react";
import { Button } from "../../components/Button";
import { useDisconnectMcp, useMcpConnections } from "../../features/me/useMcp";
import { relativeTime } from "../../lib/time";

/** Claudeとつなぐ（docs/07_ai.md の9.6） */
export function McpSection() {
  const { data } = useMcpConnections();
  const disconnect = useDisconnectMcp();
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/api/mcp`;
  const command = `claude mcp add --transport http gakunai-feedback ${url}`;

  const copy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
  };

  return (
    <section className="flex flex-col gap-3" aria-labelledby="mcp">
      <h2 id="mcp" className="text-xl font-bold">
        Claudeとつなぐ
      </h2>
      <p>
        届いたレビューを、自分のClaudeに読ませて直せます。Claude
        Codeなら、次の1行を端末で動かし、Claudeの中で/mcpを開くとブラウザが開きます。ログインして許可すると、つながります。
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <code className="max-w-full overflow-x-auto whitespace-nowrap rounded border border-gray-300 bg-white px-3 py-2 text-sm">
          {command}
        </code>
        <Button type="button" variant="secondary" onClick={copy}>
          コピー
        </Button>
        <span aria-live="polite" className="text-sm">
          {copied ? "コピーしました" : ""}
        </span>
      </div>
      <p className="text-sm text-gray-600">
        claude.aiやClaude Desktopでは、カスタムコネクターに{url}を足します。
      </p>
      {data && data.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="つないでいるアプリ">
          {data.map((c) => (
            <li
              key={c.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-gray-300 bg-white p-3"
            >
              <span className="font-bold">{c.name}</span>
              <span className="text-sm text-gray-600">
                {c.last_used_at ? `${relativeTime(c.last_used_at)}に使用` : "まだ使っていません"}
              </span>
              <button
                type="button"
                className="ml-auto min-h-11 px-2 text-danger underline"
                aria-label={`${c.name}とのつながりを切る`}
                disabled={disconnect.isPending}
                onClick={() => disconnect.mutate(c.id)}
              >
                切る
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
