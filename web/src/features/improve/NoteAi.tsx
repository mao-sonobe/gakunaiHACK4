import { Link } from "react-router-dom";
import { relativeTime } from "../../lib/time";
import { isConnected, openAiMenu } from "../me/AiConnectMenu";
import { mcpApps, type McpApp } from "../me/McpConnectSteps";
import { useMcpConnections, type McpConnection } from "../me/useMcp";
import type { Voice } from "../reviews/VoiceBoard";
import { fixPinPrompt, promptChatUrl } from "./fixPinPrompt";
import {
  useDeleteImprovementChat,
  useDeleteUpdateLogDraft,
  useImprovementChats,
  useUpdateLogDrafts,
} from "./useImprove";

/** つないだAI。最後に使ったものから並べる。どのAIをつなぐかは、右上のAIとつなぐ窓で選ぶ */
function connectedApps(connections: McpConnection[]) {
  const lastUsed = (name: string) =>
    Math.max(
      0,
      ...connections
        .filter((c) => c.name.toLowerCase().includes(name.toLowerCase()))
        .map((c) => Date.parse(c.last_used_at ?? c.created_at) || 0),
    );
  return mcpApps
    .filter((a) => isConnected(a.name, connections))
    .sort((a, b) => lastUsed(b.name) - lastUsed(a.name));
}

/**
 * 付箋に置く、AIと直すボタン（docs/05_screens.mdのS-08、docs/07_ai.mdの9.8）。「直した」の横に置く。
 * つないでいなければ「AIとつなぐ」で右上の窓を開く。つないでいれば、つないだAIの数だけ「AI改善提案（AIの名前）」を並べ、
 * 押したボタンのAIで、頼む文を入れた新しいチャットを開く。まだつないでいないAIがあれば「ほかのAIとつなぐ」も置く
 */
export function NoteAiButton({
  slug,
  voice,
  onOpened,
}: {
  slug: string;
  /** まだ直していない声。直したらnull */
  voice: Voice | null;
  onOpened: (message: string) => void;
}) {
  const { data, isPending } = useMcpConnections();
  if (isPending || voice === null) return null;
  const apps = connectedApps(data ?? []);
  if (apps.length === 0) {
    return (
      <button type="button" className="btn btn-outline bg-white/60" onClick={openAiMenu}>
        AIとつなぐ
      </button>
    );
  }

  const onOpen = async (app: McpApp) => {
    const prompt = voice.pin
      ? fixPinPrompt(slug, "pin", voice.pin.id, voice.path)
      : fixPinPrompt(slug, "review", voice.review.id, "");
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      // コピーできなくても、URLに入れて開ける
    }
    const url = promptChatUrl(app.id, prompt);
    window.open(url ?? app.chatUrl, "_blank", "noopener,noreferrer");
    onOpened(
      url === null
        ? `頼む文をコピーしました。${app.name}に貼って送ってください。`
        : `${app.name}を開きました。AIに道具を使ってよいか聞かれたら「常に許可」を選ぶと、毎回聞かれません。直し終わると、AIが書いた下書きがこの付箋に届きます。`,
    );
  };

  return (
    <>
      {apps.map((app) => (
        <button
          key={app.id}
          type="button"
          className="btn btn-outline bg-white/60"
          onClick={() => onOpen(app)}
        >
          AI改善提案（{app.name}）↗
        </button>
      ))}
      {apps.length < mcpApps.length && (
        <button type="button" className="btn btn-outline bg-white/60" onClick={openAiMenu}>
          ほかのAIとつなぐ
        </button>
      )}
    </>
  );
}

/** 付箋の中に出す、この付箋についてAIが書いた下書きと、AIと話したやり取りの記録 */
export function NoteAiRecords({ slug, voice }: { slug: string; voice: Voice }) {
  const chats = useImprovementChats(slug);
  const removeChat = useDeleteImprovementChat(slug);
  const drafts = useUpdateLogDrafts(slug);
  const removeDraft = useDeleteUpdateLogDraft(slug);
  const pinId = voice.pin?.id ?? null;
  const reviewId = voice.review.id;
  // 付箋の会話は付箋のIDで、付箋のない前のレビューの会話はレビューのIDで結び付ける
  const mine = (chats.data ?? []).filter((c) =>
    pinId !== null ? c.pin_id === pinId : c.pin_id === null && c.review_id === reviewId,
  );
  const myDrafts = (drafts.data ?? []).filter((d) =>
    pinId !== null ? (d.pin_ids ?? []).includes(pinId) : d.review_ids.includes(reviewId),
  );
  if (mine.length === 0 && myDrafts.length === 0) return null;
  const headingId = `drafts-${voice.key}`;

  return (
    <div className="flex flex-col gap-4 border-t border-ink/20 pt-5">
      {myDrafts.length > 0 && (
        <section aria-labelledby={headingId} className="flex flex-col gap-2">
          <h4 id={headingId} className="text-sm font-bold">
            AIが書いた改善の記録の下書き
          </h4>
          <p className="paper-sub text-[13px]">
            確かめて公開すると、この付箋が「直した」になり、書いた人に届きます。
          </p>
          <ul className="flex flex-col gap-2">
            {myDrafts.map((d) => (
              <li key={d.id} className="flex flex-col gap-2 rounded-md bg-white/70 p-3">
                <p className="font-bold">{d.title}</p>
                <p className="paper-sub text-[13px]">
                  {d.client_name ?? "AI"}が書きました・{relativeTime(d.created_at)}
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <Link
                    to={`/projects/${slug}/update-logs/new?draft=${d.id}`}
                    className="btn btn-ink min-h-11 px-5"
                  >
                    確かめて公開する
                  </Link>
                  <button
                    type="button"
                    className="min-h-11 text-sm underline underline-offset-4"
                    disabled={removeDraft.isPending}
                    onClick={() => removeDraft.mutate(d.id)}
                  >
                    下書きを消す
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {mine.length > 0 && (
        <details className="flex flex-col gap-2">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">
            AIとの会話（{mine.length}件）
          </summary>
          <div className="mt-2 flex flex-col gap-3">
            <p className="paper-sub text-[13px]">
              AIが送った記録です。AIの画面の会話と違うところや、記録されていないやり取りがあることがあります。
            </p>
            {mine.map((c) => (
              <section
                key={c.id}
                aria-label={`${c.client_name ?? "AI"}との会話`}
                className="flex flex-col gap-2 rounded-md bg-white/70 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[13px] font-medium">
                    {c.client_name ?? "AI"}・{relativeTime(c.updated_at)}に記録
                  </p>
                  <button
                    type="button"
                    className="min-h-11 text-sm underline underline-offset-4"
                    disabled={removeChat.isPending}
                    onClick={() => removeChat.mutate(c.id)}
                  >
                    消す
                  </button>
                </div>
                <ol className="flex flex-col gap-2">
                  {c.messages.map((m, i) => (
                    <li
                      key={i}
                      className={`max-w-[92%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-sm ${
                        m.role === "user" ? "self-end bg-ink text-white" : "self-start bg-gray-100"
                      }`}
                    >
                      <span className="sr-only">{m.role === "user" ? "あなた：" : "AI："}</span>
                      {m.text}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
