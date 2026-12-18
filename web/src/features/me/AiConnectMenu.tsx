import { useEffect, useId, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { CopyButton } from "../../components/CopyButton";
import { relativeTime } from "../../lib/time";
import { ConnectVideo } from "./ConnectVideo";
import { isLocalHost, mcpApps, mcpExamples, type McpApp } from "./McpConnectSteps";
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
 * AIを選ぶと、URLをコピーしてそのAIの設定を開き、そのAIの画面で許可するまでの動画を出す（動画がなければ文の手順）
 */
export function AiConnectMenu({ onClose }: { onClose?: () => void }) {
  const { data: connections = [] } = useMcpConnections();
  const disconnect = useDisconnectMcp();
  const url = `${window.location.origin}/api/mcp`;
  const [selected, setSelected] = useState<string | null>(null);
  const app = mcpApps.find((a) => a.id === selected && !isConnected(a.name, connections)) ?? null;
  const [copied, setCopied] = useState(false);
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

  /**
   * AIを選ぶと、URLのコピーと、そのAIの設定を開くところまでを1回で行う（Figmaの案Aの下の書き込み）。
   * コピーは、新しいタブに移ってこの画面から外れる前に始める
   */
  const start = (a: McpApp) => {
    setSelected(a.id);
    setCopied(false);
    navigator.clipboard?.writeText(url).then(
      () => setCopied(true),
      () => setCopied(false),
    );
    window.open(a.settingsUrl, "_blank", "noopener,noreferrer");
    setOpened(a.id);
    setReturned(false);
  };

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
        ふだん使っているAIとつなぐと、そのAIに届いたレビューや使われ方を読ませて、相談できます。直したあとは、直したところと考えたことを更新ログの下書きにまとめてもらえます。下書きは自分で確かめてから投稿します。AIがレビューを書いたり、作品を変えたりはしません。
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

      <section className="flex flex-col gap-2" aria-labelledby="ai-menu-add">
        <h3 id="ai-menu-add" className="text-sm font-bold">
          {connections.length > 0 ? "ほかのAIもつなぐ" : "使っているAIを選びます"}
        </h3>
        <p className="text-hint text-gray-600">
          選ぶと、つなぐURLをコピーして、そのAIの設定を新しいタブで開きます。
        </p>
        <div role="group" aria-label="つなぐAI" className="grid grid-cols-3 gap-2">
          {mcpApps.map((a) => {
            const done = isConnected(a.name, connections);
            return (
              <button
                key={a.id}
                type="button"
                aria-pressed={selected === a.id}
                disabled={done}
                className={`btn min-h-11 gap-1 px-2 ${
                  done
                    ? "border border-transparent bg-pastel-green text-ink"
                    : selected === a.id
                      ? "btn-ink"
                      : "btn-outline"
                }`}
                onClick={() => start(a)}
              >
                {done && <span aria-hidden="true">✓</span>}
                {a.name}
                {done && <span className="sr-only">（つないでいます）</span>}
              </button>
            );
          })}
        </div>
        {app?.id === "gemini" && (
          <p className="note text-sm font-bold text-danger">
            Geminiは、学校や仕事のGoogleアカウントでは使えません。個人のアカウントで使ってください。
          </p>
        )}
        {app && (
          <div
            className="flex flex-col gap-3 pt-2"
            role="group"
            aria-label={`${app.name}とのつなぎ方`}
          >
            <p aria-live="polite" className="text-sm font-bold">
              {copied
                ? `URLをコピーして、${app.name}の設定を開きました。`
                : `${app.name}の設定を開きました。URLは下の「URLだけコピー」でコピーしてください。`}
            </p>
            <ConnectVideo key={app.id} app={app} url={url} />
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={app.settingsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline min-h-11 px-4"
                onClick={() => {
                  setOpened(app.id);
                  setReturned(false);
                }}
              >
                {app.name}の設定をもう一度開く
              </a>
              <CopyButton text={url} label="URLだけコピー" />
            </div>
          </div>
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
