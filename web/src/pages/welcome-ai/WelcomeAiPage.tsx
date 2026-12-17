import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "../../components/Button";
import { CopyButton } from "../../components/CopyButton";
import { mcpApps } from "../../features/me/McpConnectSteps";
import { NotFoundPage } from "../not-found/NotFoundPage";

/** このサイトの中のパスだけを次の行き先にする（//evil.example のような外への移動を防ぐ） */
function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

/** 登録が終わったあとの行き先。AIとつなぐ途中（/connect）なら、聞かずにそのまま戻す */
export function afterSignupPath(to: string): string {
  const next = safeNext(to);
  if (next.startsWith("/connect")) return next;
  return `/welcome/ai?next=${encodeURIComponent(next)}`;
}

/** S-04c どのAIをよく使いますか。登録のすぐあとに1回だけ出す */
export function WelcomeAiPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const query = `?next=${encodeURIComponent(next)}`;

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">どのAIをよく使いますか</h1>
      <nav aria-label="つなぐAI" className="flex flex-col gap-3">
        {mcpApps.map((a) => (
          <Link key={a.id} to={`/welcome/ai/${a.id}${query}`} className="btn btn-outline w-full">
            {a.name}
          </Link>
        ))}
        <Link to={next} replace className="btn w-full text-gray-600 underline underline-offset-4">
          つながない
        </Link>
      </nav>
    </section>
  );
}

/** S-04c で選んだAIとつなぐ。貼ると、AIからS-12bの許可の画面が開く */
export function WelcomeAiConnectPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const app = mcpApps.find((a) => a.id === id);
  if (!app) return <NotFoundPage />;
  const url = `${window.location.origin}/api/mcp`;

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="text-2xl font-black">{app.name}とつなぐ</h1>
      <div className="flex flex-col gap-2">
        <p>{app.steps}</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="max-w-full overflow-x-auto whitespace-nowrap rounded bg-ink px-4 py-3 text-sm text-white">
            {url}
          </code>
          <CopyButton text={url} label="URLをコピー" />
        </div>
      </div>
      <div>
        <Button
          type="button"
          onClick={() => navigate(safeNext(params.get("next")), { replace: true })}
        >
          次へ進む
        </Button>
      </div>
    </section>
  );
}
