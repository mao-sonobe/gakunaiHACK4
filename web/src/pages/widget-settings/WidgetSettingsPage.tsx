import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { Icon } from "../../components/Icon";
import { useProject } from "../../features/projects/useProjects";
import { useWidgetActions, useWidgetSettings } from "../../features/widget/useWidget";
import { fieldErrors, formMessage } from "../../lib/errors";
import { relativeTime } from "../../lib/time";
import { NotFoundPage } from "../not-found/NotFoundPage";

const places = [
  { kind: "素のHTML", where: "</body> の直前" },
  { kind: "Vite（React、Vue）", where: "index.html の </body> の直前" },
  {
    kind: "Next.js（App Router）",
    where: 'app/layout.tsx に next/script で strategy="afterInteractive"',
  },
  { kind: "Next.js（Pages Router）", where: "pages/_document.tsx" },
];

/**
 * 許可するオリジンの形を、送る前に画面でも確かめる（最後に決めるのはサーバー）。
 * https:// とホスト（とポート）だけ。http:// は localhost と 127.0.0.1 だけ
 */
export function normalizeOrigin(input: string): string | null {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return null;
  }
  if (u.username || u.password || u.search || u.hash || u.pathname !== "/") {
    return null;
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (!(u.protocol === "https:" || (u.protocol === "http:" && local))) return null;
  return u.origin;
}

/** S-07 ウィジェットの設定 */
export function WidgetSettingsPage() {
  const { slug = "" } = useParams();
  const project = useProject(slug);
  const isMember = Boolean(project.data?.my_role);
  const settings = useWidgetSettings(slug, isMember);
  const actions = useWidgetActions(slug);
  const [copied, setCopied] = useState(false);
  const [newOrigin, setNewOrigin] = useState("");
  const [originError, setOriginError] = useState<string | null>(null);

  if (project.isPending) return <p>読み込んでいます</p>;
  if (project.error instanceof ApiError && project.error.status === 404) return <NotFoundPage />;
  if (!project.data) return <p role="alert">作品を読み込めませんでした。</p>;
  if (!isMember) return <p>このページは作品のメンバーだけが見られます。</p>;
  if (settings.isPending) return <p>読み込んでいます</p>;
  if (!settings.data) {
    return (
      <p role="alert" className="text-danger">
        ウィジェットの設定を読み込めませんでした。時間をおいて開き直してください。
      </p>
    );
  }
  const s = settings.data;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.embed_code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const addOrigin = (e: FormEvent) => {
    e.preventDefault();
    const norm = normalizeOrigin(newOrigin);
    if (norm === null) {
      setOriginError(
        "https://example.com のように、https:// とホストだけを書いてください（http:// は localhost だけ）",
      );
      return;
    }
    setOriginError(null);
    if (s.origins.includes(norm)) {
      setNewOrigin("");
      return;
    }
    actions.setOrigins.mutate([...s.origins, norm], { onSuccess: () => setNewOrigin("") });
  };

  const removeOrigin = (o: string) => actions.setOrigins.mutate(s.origins.filter((x) => x !== o));

  const regenerate = () => {
    if (
      window.confirm(
        "鍵を作り直すと、いまの埋め込みコードからの送信はすぐに受け付けなくなります。作品のコードを新しいものに書き換えて、デプロイし直してください。作り直しますか？",
      )
    ) {
      actions.regenerateKey.mutate(undefined, { onSuccess: () => setCopied(false) });
    }
  };

  const serverOriginError = fieldErrors(actions.setOrigins.error).origins;
  const lastSeen = s.last_received_at ?? s.connected_at;

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-extrabold">{project.data.title}のウィジェットの設定</h1>
        <p>
          作品に1行入れると、レビューする人が作品の画面に付箋を貼れるようになります。どの画面を見たかも記録します（入力した内容やキー入力は記録しません）。
        </p>
        <div className="flex gap-4">
          <Link to={`/projects/${slug}/dashboard`} className="link">
            ダッシュボードに戻る
          </Link>
          <Link to={`/projects/${slug}`} className="link">
            作品のページを見る
          </Link>
        </div>
      </header>

      <section className="card flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="w-status">
        <h2 id="w-status" className="text-xl font-bold">
          つながっているか
        </h2>
        <p
          aria-live="polite"
          className={`flex items-center gap-2 ${s.connected ? "font-bold text-green-700" : ""}`}
        >
          {s.connected && <Icon name="check" />}
          {s.connected
            ? `接続済み（最終受信：${lastSeen ? relativeTime(lastSeen) : "不明"}）`
            : "まだ通信がありません。埋め込みコードを入れてデプロイし、作品を開いてみてください。"}
        </p>
        <div>
          <Button
            variant="secondary"
            onClick={() => settings.refetch()}
            disabled={settings.isFetching}
          >
            {settings.isFetching ? "確かめています" : "もう一度確かめる"}
          </Button>
        </div>
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="w-embed">
        <h2 id="w-embed" className="text-xl font-bold">
          埋め込みコード
        </h2>
        <label htmlFor="embed-code" className="text-sm text-gray-700">
          作品のHTMLに貼ってください
        </label>
        <textarea
          id="embed-code"
          readOnly
          rows={3}
          value={s.embed_code}
          onFocus={(e) => e.currentTarget.select()}
          className="rounded bg-ink p-4 font-mono text-sm text-white"
        />
        <div className="flex items-center gap-3">
          <Button onClick={copy}>コードをコピーする</Button>
          <span aria-live="polite" className="text-sm text-green-700">
            {copied ? "コピーしました" : ""}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <caption className="text-left font-bold">置き場所</caption>
            <tbody>
              {places.map((p) => (
                <tr key={p.kind} className="border-t border-gray-200">
                  <th scope="row" className="py-2 pr-4 text-left font-normal">
                    {p.kind}
                  </th>
                  <td className="py-2 font-mono">{p.where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-sm text-gray-600">
          Streamlitの作品には入れられません。その場合は、フォームでレビューしてもらえます。
        </p>
        <Link to="/guide/widget" className="link">
          くわしい入れ方とコードの例
        </Link>
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="w-origins">
        <h2 id="w-origins" className="text-xl font-bold">
          許可するオリジン
        </h2>
        <p className="text-sm text-gray-600">
          ここにあるURLから開いた作品だけが、付箋や記録を送れます。デプロイ先は登録のときに入っています。手元で試すときは
          http://localhost:5173 のように足してください。
        </p>
        <ul className="flex flex-col gap-1">
          {s.origins.map((o) => (
            <li key={o} className="flex items-center gap-3">
              <span className="min-w-0 break-all font-mono text-sm">{o}</span>
              <button
                type="button"
                onClick={() => removeOrigin(o)}
                disabled={s.origins.length <= 1 || actions.setOrigins.isPending}
                aria-label={`${o}を外す`}
                className="min-h-11 shrink-0 text-sm text-danger underline disabled:opacity-50"
              >
                外す
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={addOrigin} className="flex flex-col gap-1" noValidate>
          <label htmlFor="new-origin" className="font-bold">
            足すオリジン
          </label>
          <div className="flex gap-2">
            <input
              id="new-origin"
              type="url"
              value={newOrigin}
              onChange={(e) => setNewOrigin(e.target.value)}
              placeholder="http://localhost:5173"
              aria-invalid={Boolean(originError ?? serverOriginError)}
              aria-describedby="new-origin-error"
              className="field min-w-0 flex-1"
            />
            <Button type="submit" disabled={actions.setOrigins.isPending}>
              足す
            </Button>
          </div>
          <p id="new-origin-error" className="text-sm text-danger">
            {originError ?? serverOriginError ?? ""}
          </p>
        </form>
        {actions.setOrigins.error && !serverOriginError && (
          <FormAlert message={formMessage(actions.setOrigins.error)} />
        )}
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="w-tracking">
        <h2 id="w-tracking" className="text-xl font-bold">
          行動ログ
        </h2>
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            className="h-5 w-5 accent-ink"
            role="switch"
            checked={s.tracking_enabled}
            aria-checked={s.tracking_enabled}
            disabled={actions.setTracking.isPending}
            onChange={(e) => actions.setTracking.mutate(e.target.checked)}
          />
          どの画面を見たかを記録する
        </label>
        <p className="text-sm text-gray-600">
          切っても付箋は貼れます。AI改善提案と、この人が見た画面の表示に使います。
        </p>
      </section>

      <section className="card flex flex-col gap-4 p-5 sm:p-6" aria-labelledby="w-key">
        <h2 id="w-key" className="text-xl font-bold">
          鍵の作り直し
        </h2>
        <p className="text-sm text-gray-600">
          埋め込みコードを、関係のないサイトに貼られてしまったときに使います。
        </p>
        <div>
          <Button
            variant="secondary"
            onClick={regenerate}
            disabled={actions.regenerateKey.isPending}
          >
            鍵を作り直す
          </Button>
        </div>
        {actions.regenerateKey.isSuccess && (
          <p role="status">新しい鍵にしました。上の埋め込みコードを作品に貼り直してください。</p>
        )}
      </section>
    </div>
  );
}
