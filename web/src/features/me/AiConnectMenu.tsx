import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { CopyButton } from "../../components/CopyButton";
import { relativeTime } from "../../lib/time";
import { isLocalHost, mcpApps, mcpExamples } from "./McpConnectSteps";
import { useDisconnectMcp, useMcpConnections, type McpConnection } from "./useMcp";

/** つないだアプリの名前（自分で名乗ったもの）から、どのAIかを当てる */
export const isConnected = (name: string, connections: McpConnection[]) =>
  connections.some((c) => c.name.toLowerCase().includes(name.toLowerCase()));

/** ほかの画面から、右上のAIとつなぐ窓を開く */
export const OPEN_AI_MENU = "open-ai-menu";
export const openAiMenu = () => window.dispatchEvent(new Event(OPEN_AI_MENU));

/**
 * ヘッダーの右上に置く、AIとつなぐボタン。押すと小さな窓が開く（docs/05_screens.md のS-12）。
 * ログインしているときだけ置く。閉じるボタン、外を押す、Escキー、フォーカスが外に出る、ページを移ると閉じる。AIとつなぐ・切るは、この窓だけで行う（マイページには置かない）
 */
export function AiConnectButton() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { data } = useMcpConnections();
  const connected = (data?.length ?? 0) > 0;
  const { pathname, hash } = useLocation();

  // ブラウザの戻るなどでページを移ったときも閉じる
  useEffect(() => setOpen(false), [pathname, hash]);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_AI_MENU, onOpen);
    return () => window.removeEventListener(OPEN_AI_MENU, onOpen);
  }, []);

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
          "fixed inset-x-4 top-16 z-30 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-lg border border-gray-200 bg-white p-4 shadow-lg md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-[360px]"
        }
      >
        {open && (
          <AiConnectMenu
            onClose={() => {
              setOpen(false);
              trigger.current?.focus();
            }}
          />
        )}
      </div>
    </div>
  );
}

/**
 * 窓の中身。つないでいるAIと切るボタン、ほかのAIのつなぎ方、つないだあとに頼めること。
 * AIを選ぶと、URLをコピーする、そのAIの設定を開く、（AIによっては最後の接続を押す、）許可するの手順を出す
 */
export function AiConnectMenu({ onClose }: { onClose?: () => void }) {
  const { data: connections = [] } = useMcpConnections();
  const disconnect = useDisconnectMcp();
  const url = `${window.location.origin}/api/mcp`;
  const others = mcpApps.filter((a) => !isConnected(a.name, connections));
  const [selected, setSelected] = useState<string | null>(null);
  const app = others.find((a) => a.id === selected) ?? null;
  const local = isLocalHost(window.location.hostname);
  // AIの設定を開いたあと、このタブに戻ってきたか。まだつながっていなければ押し忘れを知らせる（#144）
  const [opened, setOpened] = useState<string | null>(null);
  const [returned, setReturned] = useState(false);
  useEffect(() => {
    if (!opened) return;
    const onBack = () => {
      if (document.visibilityState === "visible") setReturned(true);
    };
    document.addEventListener("visibilitychange", onBack);
    return () => document.removeEventListener("visibilitychange", onBack);
  }, [opened]);

  return (
    <div className="flex flex-col gap-4">
      <div className="-my-2 -mr-2 flex items-center justify-between">
        <h2 className="font-bold">AIとつなぐ</h2>
        {onClose && (
          <button
            type="button"
            className="flex h-11 w-11 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100"
            onClick={onClose}
          >
            <span className="sr-only">閉じる</span>
            <svg
              aria-hidden="true"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>
      <p className="text-sm">
        ふだん使っているAIとつなぐと、そのAIに届いたレビューや使われ方を読ませて、相談できます。AIは読むことと、改善の記録の下書きを書くことだけをします。公開するのはあなたです。
      </p>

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
          <div role="group" aria-label="つなぐAI" className="flex flex-wrap gap-2">
            {others.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={selected === a.id}
                className={`btn min-h-11 px-5 ${selected === a.id ? "btn-ink" : "btn-outline"}`}
                onClick={() => setSelected(a.id)}
              >
                {a.name}
              </button>
            ))}
          </div>
          {app?.id === "gemini" && (
            <p className="note text-sm font-bold text-danger">
              Geminiは、学校や仕事のGoogleアカウントでは使えません。個人のアカウントで使ってください。
            </p>
          )}
          {app && (
            <ol className="flex flex-col gap-3 pt-2" aria-label={`${app.name}とのつなぎ方`}>
              <li className="flex flex-col gap-2">
                <p className="text-sm font-bold">1. このURLをコピーします</p>
                <code className="block break-all rounded bg-gray-100 px-3 py-2 text-sm">{url}</code>
                <div>
                  <CopyButton text={url} label="URLをコピー" />
                </div>
              </li>
              <li className="flex flex-col gap-2">
                <p className="text-sm font-bold">2. {app.name}の設定に貼ります</p>
                <p className="text-sm">{app.steps}</p>
                <div>
                  <a
                    href={app.settingsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline min-h-11 px-5"
                    onClick={() => {
                      setOpened(app.id);
                      setReturned(false);
                    }}
                  >
                    {app.name}の設定を開く
                  </a>
                </div>
              </li>
              {app.connect && (
                <li className="note flex flex-col gap-1">
                  <p className="text-sm font-bold">3. 最後に「{app.connect.button}」を押します</p>
                  <p className="text-sm">{app.connect.text}</p>
                </li>
              )}
              <li className="flex flex-col gap-1">
                <p className="text-sm font-bold">
                  {app.connect ? 4 : 3}. 許可の画面で「許可する」を押します
                </p>
                <p className="text-sm">
                  このサイトの許可の画面が開きます。許可すると、ここに✓が付きます。
                </p>
              </li>
            </ol>
          )}
          {app && returned && opened === app.id && (
            <p role="status" className="note text-sm font-bold text-danger">
              {app.connect
                ? `まだつながっていません。${app.name}の画面で、最後に「${app.connect.button}」を押しましたか？`
                : `まだつながっていません。${app.name}の画面で、許可の画面まで進みましたか？`}
            </p>
          )}
          {app && (
            <>
              {app.note && <p className="text-hint text-gray-600">{app.note}</p>}
              {local && (
                <p className="note text-sm">
                  このURLはこのパソコンの中のものなので、{app.name}
                  のサイトやアプリからはつなげません。
                </p>
              )}
            </>
          )}
        </section>
      )}

      {(connections.length > 0 || app) && (
        <section
          className="flex flex-col gap-2 border-t border-gray-200 pt-4"
          aria-labelledby="ai-menu-use"
        >
          <h3 id="ai-menu-use" className="text-sm font-bold">
            つないだら、こう頼めます
          </h3>
          {app && <p className="text-sm">{app.use}</p>}
          <ul className="flex flex-col gap-1">
            {mcpExamples.map((e) => (
              <li key={e} className="rounded bg-gray-100 px-3 py-2 text-sm">
                {e}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
