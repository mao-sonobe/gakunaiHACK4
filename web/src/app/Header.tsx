import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useLogout, useMe } from "../features/auth/useAuth";
import { useNotifications } from "../features/me/useMe";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded px-2 py-1 hover:bg-brand-light ${isActive ? "font-bold text-brand" : ""}`;

/** 共通のヘッダー（docs/05_screens.md の3章） */
export function Header() {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const notifications = useNotifications(Boolean(user));
  const unread = notifications.data?.unread ?? 0;

  const onLogout = async () => {
    // 先にトップへ移る。守られたページのままログアウトすると、ログイン画面が
    // そのページを覚えてしまい、次にログインした別の人がそこへ移ってしまう
    setOpen(false);
    navigate("/", { replace: true });
    await logout.mutateAsync();
  };

  return (
    <header className="border-b border-gray-300 bg-white">
      <div className="mx-auto flex max-w-page items-center gap-4 px-4 py-3">
        <Link to="/" className="text-lg font-bold text-brand">
          学内フィードバック
        </Link>
        <button
          type="button"
          className="ml-auto rounded border border-gray-400 px-3 py-1 md:hidden"
          aria-expanded={open}
          aria-controls="global-nav"
          onClick={() => setOpen((v) => !v)}
        >
          メニュー
        </button>
        <nav
          id="global-nav"
          aria-label="メイン"
          className={`${open ? "flex" : "hidden"} absolute left-0 right-0 top-14 flex-col gap-2 border-b border-gray-300 bg-white p-4 md:static md:ml-auto md:flex md:flex-row md:items-center md:border-0 md:p-0`}
        >
          <NavLink to="/" end className={navClass} onClick={() => setOpen(false)}>
            作品一覧
          </NavLink>
          <Link
            to="/?sort=needs_review"
            className="rounded bg-brand px-3 py-1 text-white hover:bg-brand-dark"
            onClick={() => setOpen(false)}
          >
            レビューを書く
          </Link>
          {user ? (
            <>
              <NavLink to="/notifications" className={navClass} onClick={() => setOpen(false)}>
                通知
                {unread > 0 && (
                  <span className="ml-1 rounded-full bg-danger px-2 text-sm text-white">
                    {unread}
                    <span className="sr-only">件の未読</span>
                  </span>
                )}
              </NavLink>
              <NavLink to="/mypage" className={navClass} onClick={() => setOpen(false)}>
                マイページ（{user.display_name}さん）
              </NavLink>
              <button
                type="button"
                className="rounded px-2 py-1 text-left hover:bg-brand-light"
                onClick={onLogout}
                disabled={logout.isPending}
              >
                ログアウト
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={navClass} onClick={() => setOpen(false)}>
                ログイン
              </NavLink>
              <NavLink to="/register" className={navClass} onClick={() => setOpen(false)}>
                登録
              </NavLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
