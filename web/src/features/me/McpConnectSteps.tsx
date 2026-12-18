import { useState } from "react";
import { CopyButton } from "../../components/CopyButton";

/** 手元のパソコンの中のURLか。claude.ai、ChatGPT、Geminiは、インターネットに公開されたURLにしかつなげない */
export const isLocalHost = (host: string) =>
  host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost");

type Terminal = { name: string; command: (url: string) => string; after: string };

/** URLを貼るだけでつなげるAI。どれも貼ったあと、ブラウザで許可の画面（S-12b）が開く */
export interface McpApp {
  id: string;
  name: string;
  where: string;
  /** コネクターを足す設定の画面 */
  settingsUrl: string;
  /** 新しいチャットを開くURL */
  chatUrl: string;
  /** 設定の画面で、どこを押してURLを貼るか */
  steps: string;
  /** 足したあと、最後に押さないとつながらないボタン。押し忘れやすいので、手順を1つ分ける */
  connect: { button: string; text: string } | null;
  /** つないだあと、チャットでどう呼び出すか */
  use: string;
  note: string | null;
  terminal: Terminal | null;
}

export const mcpApps: McpApp[] = [
  {
    id: "claude",
    name: "Claude",
    where: "claude.ai、Claude Desktop",
    settingsUrl: "https://claude.ai/settings/connectors",
    chatUrl: "https://claude.ai/new",
    steps:
      "開いた画面で「カスタムコネクターを追加」を押し、名前（たとえば学内フィードバック）とURLを入れて「追加」を押します。",
    connect: {
      button: "接続する",
      text: "追加しただけでは、まだつながっていません。一覧に出た学内フィードバックの「接続する」（または「連携」）を押してください。",
    },
    use: "チャットの入力欄の＋から、学内フィードバックがオンになっているのを確かめて、そのまま頼みます。",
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
    where: "chatgpt.com",
    settingsUrl: "https://chatgpt.com/plugins",
    chatUrl: "https://chatgpt.com/",
    steps:
      "開いたプラグインの画面で、右上の「追加」から「カスタム MCP サーバーを追加」を選びます。名前とURLを入れ、認証はOAuthのまま、「理解したうえで続けます」にチェックを入れて「プラグインとして作成」を押します。",
    connect: {
      button: "学内フィードバック に進む",
      text: "作成のあとに出る「学内フィードバック に進む」を押してください。押さないと、プラグインはできてもつながりません。",
    },
    use: "チャットの入力欄で＠を打ち、作ったプラグインを選んでから頼みます。",
    note: "スマホのアプリからは足せません。プランによっては「カスタム MCP サーバーを追加」が出ないことがあります。",
    terminal: null,
  },
  {
    id: "gemini",
    name: "Gemini",
    where: "ブラウザのGemini",
    settingsUrl: "https://gemini.google.com/customize/connectors",
    chatUrl: "https://gemini.google.com/app",
    steps:
      "開いたコネクターの画面で「＋カスタム」（または「カスタムアプリを追加」）を押し、URLを貼って「次へ」を押します。",
    connect: null,
    use: "ふつうのチャット（一時チャットでないもの）の入力欄で＠を打ち、つないだアプリを選んでから頼みます。",
    note: "今は、アメリカの18歳以上の個人のGoogleアカウントで、英語の設定のときだけ使えます。大学のアカウントでは使えません。",
    terminal: {
      name: "Gemini CLI",
      command: (url) => `gemini mcp add --transport http gakunai-feedback ${url}`,
      after: "Geminiの中で/mcp auth gakunai-feedbackを入れると、ブラウザで許可の画面が開きます。",
    },
  },
];

/** つないだあと、AIにこう頼める例（docs/07_ai.md の9.4、9.6） */
export const mcpExamples = [
  "届いたレビューをまとめて、次に直すところを3つ挙げて",
  "自分の作品は、どの画面で人が離れているか教えて",
  "まだレビューが少ない作品を教えて",
  "いま直したところと工夫したことを、改善の記録の下書きにして",
];

/** AIとつなぐ手順。最初にAIを選び、そのAIでできることと貼り方を出す。ダッシュボードの改善タブで使う（docs/07_ai.md の9.6、9.7） */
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
            {app.connect && (
              <p className="note text-sm">
                <strong>最後に「{app.connect.button}」を押します。</strong>
                {app.connect.text}
              </p>
            )}
            <p>このサイトの許可の画面が開くので、「許可する」を押すと、つながります。</p>
            {app.note && <p className="text-hint text-gray-600">{app.note}</p>}
            {isLocalHost(window.location.hostname) && (
              <p className="note text-sm">
                このURLはこのパソコンの中のものなので、{app.name}
                のサイトやアプリからはつなげません。公開したサイトで試してください。
              </p>
            )}
          </section>

          <section className="flex flex-col gap-2" aria-labelledby="mcp-use">
            <h3 id="mcp-use" className="font-bold">
              つないだあと
            </h3>
            <p>
              {app.use}たとえば次のように頼むと、AIがこのサイトから作品やレビューを読んで答えます。
            </p>
            <ul className="flex list-disc flex-col gap-1 pl-6">
              {mcpExamples.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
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
