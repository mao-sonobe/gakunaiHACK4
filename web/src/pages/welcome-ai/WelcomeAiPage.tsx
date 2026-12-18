import { useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { mcpApps } from "../../features/me/McpConnectSteps";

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

/**
 * S-04c どのAIをよく使いますか。登録のすぐあとに1回だけ出す。
 * AIを押すと、URLをコピーしてそのAIの設定を新しいタブで開く。貼るとAIからS-12bが開く
 */
export function WelcomeAiPage() {
  const [params] = useSearchParams();
  // 登録したすぐあとの知らせ（S-04：確認のメールを送った、OB・OGを申請した）
  const signupNotice = (useLocation().state as { signupNotice?: string } | null)?.signupNotice;
  const next = safeNext(params.get("next"));
  const [message, setMessage] = useState("");
  const url = `${window.location.origin}/api/mcp`;

  const open = async (app: (typeof mcpApps)[number]) => {
    window.open(app.settingsUrl, "_blank", "noopener");
    try {
      await navigator.clipboard.writeText(url);
      setMessage(`URLをコピーしました。${app.name}の設定に貼ってください。`);
    } catch {
      setMessage(`${app.name}の設定に、${url}を貼ってください。`);
    }
  };

  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      {signupNotice && (
        <p role="status" className="rounded-2xl bg-pastel-green p-4 font-bold">
          ✓ {signupNotice}
        </p>
      )}
      <h1 className="text-2xl font-black">どのAIをよく使いますか</h1>
      <div role="group" aria-label="つなぐAI" className="flex flex-col gap-3">
        {mcpApps.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => void open(a)}
            className="btn btn-outline w-full"
          >
            {a.name}
          </button>
        ))}
        {message ? (
          <>
            <p role="status">{message}</p>
            <Link to={next} replace className="btn btn-brand w-full">
              次へ進む
            </Link>
          </>
        ) : (
          <Link to={next} replace className="btn w-full text-gray-600 underline underline-offset-4">
            つながない
          </Link>
        )}
      </div>
    </section>
  );
}
