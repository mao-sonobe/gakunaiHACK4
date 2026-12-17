import { Navigate, useParams } from "react-router-dom";
import { FormAlert } from "../../components/FormAlert";
import { useStartedReview } from "../../features/reviews/useReviews";
import { formMessage } from "../../lib/errors";

/** 作品の「フォームでレビューする」から来る。下書きを作って S-09 へ移る */
export function ReviewStartPage() {
  const { slug = "" } = useParams();
  const { draft, error } = useStartedReview(slug);

  if (draft) return <Navigate to={`/reviews/${draft.id}/edit`} replace />;
  if (error) return <FormAlert message={formMessage(error)} />;
  return <p>レビューの準備をしています</p>;
}
