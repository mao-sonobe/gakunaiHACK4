import { useEffect, useRef, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { FormAlert } from "../../components/FormAlert";
import { useStartReview } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";

/** 作品の「フォームでレビューする」「この画面で使ってレビューする」から来る。下書きを作って S-09 か S-19 へ移る */
export function ReviewStartPage() {
  const { slug = "" } = useParams();
  const [params] = useSearchParams();
  const next = params.get("mode") === "preview" ? "preview" : "edit";
  const start = useStartReview(slug);
  const started = useRef(false);
  // StrictMode では一度外してからつけ直すので、useMutation の結果は2回目に届かない。結果はこの画面の状態に持つ
  const [draftId, setDraftId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    // StrictMode で2回呼ばれても、下書きを2つ作らない
    if (started.current) return;
    started.current = true;
    start.mutateAsync().then((r) => setDraftId(r.id), setError);
  }, [start]);

  if (draftId) return <Navigate to={`/reviews/${draftId}/${next}`} replace />;
  if (error) return <FormAlert message={formMessage(error)} />;
  return <p>レビューの準備をしています</p>;
}
