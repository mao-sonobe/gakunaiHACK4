import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">ページが見つかりません</h1>
      <p>URLが変わったか、削除された可能性があります。</p>
      <Link to="/" className="text-brand underline">
        作品一覧へ戻る
      </Link>
    </section>
  );
}
