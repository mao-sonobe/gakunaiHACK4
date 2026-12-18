import { Link, useNavigate } from "react-router-dom";
import { ApiError } from "../../api/client";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { formMessage } from "../../lib/errors";
import { useProjectReviews } from "../reviews/useReviews";
import { relativeTime } from "../../lib/time";
import { OwnClaude, recordPrompt } from "./OwnClaude";
import { CopyButton } from "../../components/CopyButton";
import {
  useDeleteUpdateLogDraft,
  useRequestSuggestion,
  useSuggestions,
  useUpdateLogDrafts,
  useUpdateLogs,
} from "./useImprove";

export const suggestionStatusLabels = {
  queued: "作成中",
  running: "作成中",
  done: "完了",
  failed: "失敗",
} as const;

/** S-08 の改善タブ：AI改善提案と更新ログ */
export function ImproveTab({ slug, repoUrl }: { slug: string; repoUrl: string | null }) {
  const navigate = useNavigate();
  const suggestions = useSuggestions(slug, true);
  const request = useRequestSuggestion(slug);
  const logs = useUpdateLogs(slug);
  const drafts = useUpdateLogDrafts(slug);
  const deleteDraft = useDeleteUpdateLogDraft(slug);
  // チームのキーでサーバーが作れるときだけ、サイトのAIで作る仕組みを出す
  const serverAi = suggestions.data?.serverAi === true;
  // 改善提案に入るのは読めるレビューだけ。まだ読めない（モザイクの）レビューは入らない
  const reviews = useProjectReviews(slug);
  const all = reviews.data?.reviews ?? [];
  const readable = all.filter((r) => !r.locked).length;
  const locked = all.length - readable;
  const noReadable = reviews.isSuccess && readable === 0;
  const remaining = suggestions.data?.remainingToday ?? null;
  const limitReason = suggestions.data?.limitReason ?? null;
  // サーバーにまだ改善提案のAPIがないとき（404）は、ボタンを止めて準備中と出す
  const unavailable = suggestions.error instanceof ApiError && suggestions.error.status === 404;

  const onRequest = () =>
    request.mutate(undefined, {
      onSuccess: (s) => navigate(`/projects/${slug}/suggestions/${s.id}`),
    });

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3" aria-labelledby="suggest-heading">
        <h2 id="suggest-heading" className="text-xl font-black">
          改善提案を作る
        </h2>
        <p className="text-hint text-gray-600">
          つないだ自分のAIが、読めるレビューと作品の画面の動きを読んで、直すところを考えます。
          {repoUrl ? "手元のコードも見せると、直すファイルまで出せます。" : ""}
        </p>
        {reviews.isSuccess && (
          <p className="text-sm" role="status">
            {noReadable
              ? "読めるレビューがまだないので、改善提案は作れません。ほかの作品にレビューを書くと、届いたレビューが読めるようになります。"
              : `読めるレビュー${readable}件をもとに考えます。${locked > 0 ? `まだ読めない${locked}件は入りません。` : ""}`}
          </p>
        )}
        <OwnClaude slug={slug} disabled={noReadable} />
        {serverAi && (
          <details className="flex flex-col gap-3">
            <summary className="cursor-pointer text-sm">
              サイトのAIで作る（チームのキーを使う）
            </summary>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                onClick={onRequest}
                disabled={
                  request.isPending ||
                  remaining === 0 ||
                  limitReason !== null ||
                  unavailable ||
                  noReadable
                }
              >
                サイトのAIで作る
              </Button>
              {limitReason === "monthly" ? (
                <span className="text-sm">今月はAIの利用上限に達しました</span>
              ) : limitReason === "daily" ? (
                <span className="text-sm">この作品の今日の改善提案の回数を使い切りました</span>
              ) : (
                remaining !== null && (
                  <span className="text-sm">今日はあと{remaining}回作れます</span>
                )
              )}
            </div>
            <FormAlert message={formMessage(request.error)} />
            {suggestions.isPending ? (
              <p>読み込んでいます</p>
            ) : suggestions.error ? (
              <p className="text-danger">改善提案を読み込めませんでした。</p>
            ) : suggestions.data.suggestions.length === 0 ? (
              <p>まだ改善提案はありません。</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {suggestions.data.suggestions.map((s) => (
                  <li key={s.id}>
                    <Link to={`/projects/${slug}/suggestions/${s.id}`} className="link">
                      {relativeTime(s.created_at)}の改善提案
                    </Link>
                    <span className="ml-2 text-hint text-gray-600">
                      {suggestionStatusLabels[s.status]}
                      {s.status === "done" && `（候補${s.items.length}件）`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="drafts-heading">
        <h2 id="drafts-heading" className="text-xl font-black">
          AIが書いた改善の記録の下書き
        </h2>
        <p className="text-hint text-gray-600">
          直したら、AIに「直したことを学内フィードバックに記録して」と頼むと、直したところと工夫したことがここに下書きで届きます。確かめて公開するまで、レビューを書いた人には知らせません。
        </p>
        <div>
          <CopyButton text={recordPrompt(slug)} label="記録を頼む文をコピー" />
        </div>
        {drafts.isPending ? (
          <p>読み込んでいます</p>
        ) : drafts.error ? (
          <p className="text-danger">下書きを読み込めませんでした。</p>
        ) : drafts.data.length === 0 ? (
          <p>まだ下書きはありません。</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {drafts.data.map((d) => (
              <li key={d.id} className="card flex flex-col gap-2 p-4">
                <p className="font-bold">{d.title}</p>
                <p className="text-hint text-gray-600">
                  {d.client_name ?? "AI"}が書きました・{relativeTime(d.created_at)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to={`/projects/${slug}/update-logs/new?draft=${d.id}`}
                    className="btn btn-ink min-h-11 px-5"
                  >
                    確かめて公開する
                  </Link>
                  <button
                    type="button"
                    className="btn btn-outline min-h-11 px-5"
                    disabled={deleteDraft.isPending}
                    onClick={() => deleteDraft.mutate(d.id)}
                  >
                    消す
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="logs-heading">
        <h2 id="logs-heading" className="text-xl font-black">
          更新ログ
        </h2>
        <p className="text-hint text-gray-600">
          直したことを書くと、もとになったレビューを書いた人に届きます。
        </p>
        <Link to={`/projects/${slug}/update-logs/new`} className="self-start btn btn-outline">
          更新ログを書く
        </Link>
        {logs.isPending ? (
          <p>読み込んでいます</p>
        ) : logs.error ? (
          <p className="text-danger">更新ログを読み込めませんでした。</p>
        ) : logs.data.length === 0 ? (
          <p>まだ更新ログはありません。</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {logs.data.map((log) => (
              <li key={log.id} className="card p-4">
                <p className="font-bold">{log.title}</p>
                <p className="text-hint text-gray-600">
                  {relativeTime(log.published_at)}・{log.author.display_name}
                  {log.review_count > 0 && `・対応したレビュー${log.review_count}件`}
                </p>
                {log.body && <p className="mt-2 whitespace-pre-wrap">{log.body}</p>}
                {log.change_url && (
                  <a
                    href={log.change_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm link"
                  >
                    変更を見る
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
