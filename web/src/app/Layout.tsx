import { Outlet } from "react-router-dom";
import { Header } from "./Header";

export function Layout() {
  return (
    <div className="min-h-screen bg-gray-50 leading-body text-gray-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:bg-white focus:p-2"
      >
        本文へ移動
      </a>
      <Header />
      <main id="main" className="mx-auto max-w-page px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
