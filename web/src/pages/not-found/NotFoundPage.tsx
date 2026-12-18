import { Link } from "react-router-dom";

/** C7 ページが見つからない。ほかのアカウントの画面と同じ、真ん中のカードにする */
export function NotFoundPage() {
  return (
    <section className="card mx-auto flex w-full max-w-md flex-col gap-6 p-6 sm:p-8">
      <h1 className="break-keep text-2xl font-black">
        ページが
        <wbr />
        見つかりません
      </h1>
      <p>URLが変わったか、削除された可能性があります。</p>
      <Link to="/" className="btn btn-brand w-full">
        作品一覧へ戻る
      </Link>
    </section>
  );
}
