import { useEffect, useRef } from "react";
import { Navigate, useParams } from "react-router-dom";
import { FormAlert } from "../../components/FormAlert";
import { useStartReview } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";

/** 作品の「フォームでレビューする」から来る。下書きを作って S-09 へ移る */
export function ReviewStartPage() {
  const { slug = "" } = useParams();
  const start = useStartReview(slug);
  const started = useRef(false);

  useEffect(() => {
    // StrictMode で2回呼ばれても、下書きを2つ作らない
    if (started.current) return;
    started.current = true;
    start.mutate();
  }, [start]);

  if (start.data) return <Navigate to={`/reviews/${start.data.id}/edit`} replace />;
  if (start.error) return <FormAlert message={formMessage(start.error)} />;
  return <p>レビューの準備をしています</p>;
}
