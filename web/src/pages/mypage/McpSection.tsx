import { McpConnectSteps } from "../../features/me/McpConnectSteps";
import { useDisconnectMcp, useMcpConnections } from "../../features/me/useMcp";
import { relativeTime } from "../../lib/time";

/** AIとつなぐ（docs/07_ai.md の9.6、9.7） */
export function McpSection() {
  const { data } = useMcpConnections();
  const disconnect = useDisconnectMcp();

  return (
    <section className="flex flex-col gap-3" aria-labelledby="mcp">
      <h2 id="mcp" className="text-xl font-black">
        AIとつなぐ
      </h2>
      <p>届いたレビューを、自分のAI（Claude、ChatGPT、Geminiなど）に読ませて直せます。</p>
      <McpConnectSteps />
      {data && data.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="つないでいるアプリ">
          {data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 card p-4">
              <span className="font-bold">{c.name}</span>
              <span className="text-hint text-gray-600">
                {c.last_used_at ? `${relativeTime(c.last_used_at)}に使用` : "まだ使っていません"}
              </span>
              <button
                type="button"
                className="ml-auto min-h-11 px-2 text-danger underline underline-offset-4"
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
