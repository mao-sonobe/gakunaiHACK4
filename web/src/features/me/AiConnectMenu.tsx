import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CopyButton } from "../../components/CopyButton";
import { relativeTime } from "../../lib/time";
import { isLocalHost, mcpApps } from "./McpConnectSteps";
import { useDisconnectMcp, useMcpConnections, type McpConnection } from "./useMcp";

/** つないだアプリの名前（自分で名乗ったもの）から、どのAIかを当てる */
const isConnected = (name: string, connections: McpConnection[]) =>
  connections.some((c) => c.name.toLowerCase().includes(name.toLowerCase()));

/**
 * ヘッダーの右上に置く、AIとつなぐボタン。押すと小さな窓が開く（docs/05_screens.md のS-12）。
 * ログインしているときだけ置く。外を押す、Escキー、フォーカスが外に出ると閉じる
 */
export function AiConnectButton() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { data } = useMcpConnections();
  const connected = (data?.length ?? 0) > 0;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="md:relative"
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        className="relative flex h-11 w-11 items-center justify-center rounded-full bg-brand-light text-brand-dark hover:bg-pastel-purple"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="sr-only">AIとつなぐ{connected && "（つないでいます）"}</span>
        <svg
          aria-hidden="true"
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        >
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z" />
        </svg>
        {connected && (
          <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand" />
        )}
      </button>
      <div
        id={id}
        role="dialog"
        aria-label="AIとつなぐ"
        hidden={!open}
        className={
          "fixed inset-x-4 top-16 z-30 rounded-lg border border-gray-200 bg-white p-4 shadow-lg md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-[360px]"
        }
      >
        {open && <AiConnectMenu />}
      </div>
    </div>
  );
}

/** 窓の中身。つないでいるAIと切るボタン、ほかのAIをつなぐボタン */
export function AiConnectMenu() {
  const { data: connections = [] } = useMcpConnections();
  const disconnect = useDisconnectMcp();
  const [message, setMessage] = useState("");
  const url = `${window.location.origin}/api/mcp`;
  const others = mcpApps.filter((a) => !isConnected(a.name, connections));
  // Claude Codeは手元のパソコンで動くので、このパソコンの中のURLにもつなげる
  const claudeCode = others.find((a) => a.id === "claude")?.terminal ?? null;

  const connect = async (app: (typeof mcpApps)[number]) => {
    window.open(app.settingsUrl, "_blank", "noopener");
    try {
      await navigator.clipboard.writeText(url);
      setMessage(
        `URLをコピーして${app.name}の設定を開きました。そこに貼ると、許可の画面が開きます。`,
      );
    } catch {
      setMessage(`${app.name}の設定を開きました。次のURLを貼ってください：${url}`);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-bold">AIとつなぐ</h2>
      {connections.length > 0 && (
        <ul className="flex flex-col gap-2" aria-label="つないでいるAI">
          {connections.map((c) => (
            <li
              key={c.id}
              className="flex items-center gap-2 rounded bg-pastel-green py-1 pl-3 pr-1"
            >
              <span aria-hidden="true" className="font-bold">
                ✓
              </span>
              <span className="font-bold">{c.name}</span>
              <span className="text-hint text-gray-600">
                {c.last_used_at ? `${relativeTime(c.last_used_at)}に使用` : "まだ使っていません"}
              </span>
              <button
                type="button"
                className="ml-auto min-h-11 px-2 text-sm text-danger underline underline-offset-4"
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
      {others.length > 0 && (
        <section className="flex flex-col gap-2" aria-labelledby="ai-menu-add">
          <h3 id="ai-menu-add" className="text-sm font-bold">
            {connections.length > 0 ? "ほかのAIもつなぐ" : "使っているAIを選びます"}
          </h3>
          <div className="flex flex-wrap gap-2">
            {others.map((a) => (
              <button
                key={a.id}
                type="button"
                className="btn btn-outline min-h-11 px-5"
                onClick={() => void connect(a)}
              >
                {a.name}
              </button>
            ))}
          </div>
          <p aria-live="polite" className="text-sm">
            {message}
          </p>
          {isLocalHost(window.location.hostname) && (
            <p className="note text-sm">
              このURLはこのパソコンの中のものなので、AIのサイトやアプリからはつなげません。
            </p>
          )}
        </section>
      )}
      {claudeCode && (
        <section
          className="flex flex-col gap-2 border-t border-gray-200 pt-4"
          aria-labelledby="ai-menu-terminal"
        >
          <h3 id="ai-menu-terminal" className="text-sm font-bold">
            {claudeCode.name}なら1行でつなげます
          </h3>
          <code className="block break-all rounded bg-ink px-3 py-2 text-sm text-white">
            {claudeCode.command(url)}
          </code>
          <div>
            <CopyButton text={claudeCode.command(url)} label="コマンドをコピー" />
          </div>
          <p className="text-sm">端末に貼って動かします。{claudeCode.after}</p>
        </section>
      )}
      <Link to="/mypage#mcp" className="link text-sm">
        くわしいつなぎ方
      </Link>
    </div>
  );
}
