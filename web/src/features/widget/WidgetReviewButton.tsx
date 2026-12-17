import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { formMessage } from "../../lib/errors";
import { useMe } from "../auth/useAuth";
import { useStartReviewSession } from "./useWidget";

/**
 * 「作品の上でレビューする」。作品を新しいタブで開き、ウィジェットのレビューバーから付箋を貼ってもらう。
 * ブラウザは、待ったあとに開くタブを止めることがあるので、押したときに空のタブを先に開いておく
 */
export function WidgetReviewButton({ slug }: { slug: string }) {
  const { data: user } = useMe();
  const navigate = useNavigate();
  const location = useLocation();
  const start = useStartReviewSession(slug);
  const [blockedUrl, setBlockedUrl] = useState<string | null>(null);

  const onClick = async () => {
    if (!user) {
      navigate("/login", { state: { from: location.pathname + location.search } });
      return;
    }
    setBlockedUrl(null);
    const tab = window.open("", "_blank");
    try {
      const session = await start.mutateAsync();
      if (tab) {
        // 作品のページから、このタブを操作できないようにする
        tab.opener = null;
        tab.location.href = session.open_url;
      } else {
        setBlockedUrl(session.open_url);
      }
    } catch {
      tab?.close();
    }
  };

  const reviewId = start.data?.review_id;

  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={onClick} disabled={start.isPending}>
        {start.isPending ? "作品を開いています" : "作品の上でレビューする"}
      </Button>
      <FormAlert message={formMessage(start.error)} />
      {blockedUrl && (
        <p role="status">
          ブラウザが新しいタブを止めました。次のリンクから作品を開いてください。
          <a
            href={blockedUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand underline"
          >
            作品を開く
          </a>
        </p>
      )}
      {reviewId && !blockedUrl && (
        <div role="status" className="max-w-prose rounded bg-brand-light p-3 text-sm">
          <p>
            作品を新しいタブで開きました。画面の下のバーの「付箋を貼る」で、気になったところに付箋を貼れます。終わったら「レビューを仕上げる」を押してください。
          </p>
          <Link to={`/reviews/${reviewId}/edit`} className="text-brand underline">
            このタブでレビューを仕上げる
          </Link>
        </div>
      )}
    </div>
  );
}
