import type { ReactNode } from "react";
import { NotFoundPage } from "../pages/not-found/NotFoundPage";
import { useMe } from "../features/auth/useAuth";
import { RequireAuth } from "./RequireAuth";

/** 運営だけの画面。運営でなければ、画面があることも見せない（見つからない扱い）。確かめるのはサーバーの役目 */
export function RequireAdmin({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <AdminOnly>{children}</AdminOnly>
    </RequireAuth>
  );
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { data: user } = useMe();
  if (user?.role !== "admin") return <NotFoundPage />;
  return <>{children}</>;
}
