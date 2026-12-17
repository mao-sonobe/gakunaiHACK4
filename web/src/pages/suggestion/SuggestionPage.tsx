import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../../api/client";
import type { SuggestionItem } from "../../api/types";
import { Button } from "../../components/Button";
import { useDecideItem, useSuggestion } from "../../features/improve/useImprove";
import { useProject } from "../../features/projects/useProjects";
import { NotFoundPage } from "../not-found/NotFoundPage";

const effortLabels = { S: "手間：小", M: "手間：中", L: "手間：大" } as const;

/** S-11 AI改善提案 */
export function SuggestionPage() {
  const { id = "", slug = "" } = useParams();
  const { data: s, isPending, error } = useSuggestion(id);
  const repoUrl = useProject(slug).data?.repo_url ?? null;

  if (isPending) return <p>読み込んでいます</p>;
  if (error instanceof ApiError && (error.status === 404 || error.status === 403))
    return <NotFoundPage />;
  if (error || !s) return <p role="alert">改善提案を読み込めませんでした。</p>;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">AI改善提案</h1>
        <Link to={`/projects/${slug}/dashboard?tab=improve`} className="text-brand underline">
          ダッシュボードに戻る
        </Link>
      </header>

      {(s.status === "queued" || s.status === "running") && (
        <p role="status">
          作成しています。
          {s.review_count !== null &&
            `レビュー${s.review_count}件${s.file_count ? `、ファイル${s.file_count}個` : ""}を読んでいます。`}
          このページを開いたままにしておくと、できたときに表示されます。
        </p>
      )}

      {s.status === "failed" && (
        <p role="alert" className="text-danger">
          {s.failure_reason === "ai_unavailable"
            ? "AIのサービスにつながりませんでした。時間をおいてもう一度試してください。"
            : "提案を作れませんでした。"}
          回数は使っていません。届いたレビューはそのまま読めます。
        </p>
      )}

      {s.status === "done" && (
        <>
          {s.overall && <p className="rounded bg-brand-light p-4">{s.overall}</p>}
          {s.repo_read === false && (
            <p className="text-sm text-gray-600">
              リポジトリを読めなかったので、ファイルの指定はありません。
            </p>
          )}
          <ol className="flex flex-col gap-4">
            {[...s.items]
              .sort((a, b) => a.rank - b.rank)
              .map((item) => (
                <li key={item.id}>
                  <ItemCard
                    item={item}
                    rank={item.rank}
                    suggestionId={s.id}
                    slug={slug}
                    repoUrl={repoUrl}
                  />
                </li>
              ))}
          </ol>
          <p className="text-sm text-gray-600">
            提案は参考です。直す内容は自分で確かめてから決めてください。
          </p>
        </>
      )}
    </div>
  );
}

function ItemCard({
  item,
  rank,
  suggestionId,
  slug,
  repoUrl,
}: {
  item: SuggestionItem;
  rank: number;
  suggestionId: string;
  slug: string;
  repoUrl: string | null;
}) {
  const decide = useDecideItem(suggestionId);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(item.prompt);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="flex flex-col gap-3 rounded border border-gray-300 bg-white p-4">
      <h2 className="text-lg font-bold">
        {rank}. {item.title}
        <span className="ml-2 rounded bg-gray-100 px-2 text-sm font-normal">
          {effortLabels[item.effort]}
        </span>
      </h2>
      <p className="whitespace-pre-wrap">{item.rationale}</p>

      {item.evidence_review_ids.length > 0 && (
        <p className="text-sm">
          根拠にしたレビュー：
          {item.evidence_review_ids.map((rid, i) => (
            <span key={rid}>
              {i > 0 && "、"}
              <Link
                to={`/projects/${slug}/dashboard#review-${rid}`}
                className="text-brand underline"
              >
                #{rid}
              </Link>
            </span>
          ))}
        </p>
      )}

      {item.consistency === "not_reached" ? (
        <p className="rounded border border-danger bg-danger-light p-2 text-sm text-danger">
          指摘した人はこの画面まで進んでいません。指摘の前提を確認してください。
          {item.consistency_note && <>（{item.consistency_note}）</>}
        </p>
      ) : (
        (item.evidence_behavior || item.consistency_note) && (
          <p className="text-sm text-gray-600">
            行動データ：{item.evidence_behavior ?? item.consistency_note}
          </p>
        )
      )}

      {item.related_files.length > 0 && (
        <div className="text-sm">
          関係しそうなファイル：
          <ul className="ml-4 list-disc">
            {item.related_files.map((f) => (
              <li key={f}>
                {repoUrl ? (
                  <a
                    href={`${repoUrl.replace(/\/$/, "")}/blob/HEAD/${f}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-brand underline"
                  >
                    <code>{f}</code>
                  </a>
                ) : (
                  <code>{f}</code>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div>
        <h3 className="text-sm font-medium text-gray-600">手順</h3>
        <ol className="ml-5 list-decimal">
          {item.steps.map((step, i) => (
            <li key={i}>{step}</li>
          ))}
        </ol>
      </div>

      <details>
        <summary className="cursor-pointer text-sm text-brand">貼り付け用のプロンプト</summary>
        <pre className="mt-2 whitespace-pre-wrap rounded bg-gray-100 p-3 text-sm">
          {item.prompt}
        </pre>
        <Button type="button" variant="secondary" onClick={() => void copy()} className="mt-2">
          コピーする
        </Button>
        <span aria-live="polite" className="ml-2 text-sm text-gray-600">
          {copied ? "コピーしました" : ""}
        </span>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          aria-pressed={item.decision === "adopted"}
          disabled={decide.isPending}
          onClick={() => decide.mutate({ id: item.id, decision: "adopted" })}
        >
          採用する
        </Button>
        <Button
          type="button"
          variant="secondary"
          aria-pressed={item.decision === "skipped"}
          disabled={decide.isPending}
          onClick={() => decide.mutate({ id: item.id, decision: "skipped" })}
        >
          見送る
        </Button>
        {item.decision && (
          <span className="text-sm text-gray-600">
            {item.decision === "adopted" ? "採用しました" : "見送りました"}
          </span>
        )}
      </div>
    </article>
  );
}
