import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-extrabold">ページが見つかりません</h1>
      <p>URLが変わったか、削除された可能性があります。</p>
      <Link to="/" className="link">
        作品一覧へ戻る
      </Link>
    </section>
  );
}
