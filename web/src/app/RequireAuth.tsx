import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useMe } from "../features/auth/useAuth";

/** ログインが要る画面。していなければログインへ送り、終わったら戻す */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data: user, isPending } = useMe();
  const location = useLocation();
  if (isPending) return <p>読み込んでいます</p>;
  if (!user) {
    // ?tab=improve のようなクエリも覚えて、ログインのあとに同じ画面へ戻す
    const from = location.pathname + location.search + location.hash;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  return <>{children}</>;
}
