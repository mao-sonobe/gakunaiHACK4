import { Outlet, useSearchParams } from "react-router-dom";
import { PICK_PARAM, PickSheet } from "../features/home/PickSheet";
import { Header } from "./Header";

export function Layout() {
  const [params] = useSearchParams();
  return (
    <div className="min-h-screen bg-gray-50 font-sans leading-body text-gray-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:bg-white focus:p-2"
      >
        本文へ移動
      </a>
      <Header />
      <main id="main" className="mx-auto max-w-page px-4 pb-24 pt-8">
        <Outlet />
      </main>
      {params.has(PICK_PARAM) && <PickSheet />}
    </div>
  );
}
