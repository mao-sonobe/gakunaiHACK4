import { Link, NavLink, useNavigate } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { Dropdown } from "../components/Dropdown";
import { Icon } from "../components/Icon";
import { useLogout, useMe } from "../features/auth/useAuth";
import { useNotifications } from "../features/me/useMe";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center text-sm hover:text-brand ${isActive ? "font-bold" : ""}`;
const menuItem =
  "flex min-h-11 w-full items-center rounded px-3 text-left text-sm hover:bg-gray-100";

/** 共通のヘッダー（docs/05_screens.md の3章） */
export function Header() {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const notifications = useNotifications(Boolean(user));
  const unread = notifications.data?.unread ?? 0;

  const onLogout = async () => {
    // 先にトップへ移る。守られたページのままログアウトすると、ログイン画面が
    // そのページを覚えてしまい、次にログインした別の人がそこへ移ってしまう
    navigate("/", { replace: true });
    await logout.mutateAsync();
  };

  return (
    <header className="border-b border-gray-200">
      <div className="mx-auto flex max-w-page items-center gap-3 px-4 py-3 sm:gap-6">
        <Link to="/" className="flex min-h-11 items-center gap-2 font-bold sm:text-lg">
          <span
            aria-hidden="true"
            className="h-6 w-6 -rotate-6 rounded-[4px] border-b-2 border-r-2 border-ink bg-note"
          />
          学内フィードバック
        </Link>
        <nav aria-label="メイン" className="hidden items-center gap-6 md:flex">
          <NavLink to="/" end className={navClass}>
            作品一覧
          </NavLink>
          {user && (
            <NavLink to="/mypage" className={navClass}>
              自分の作品
            </NavLink>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          <Link to="/?sort=needs_review" className="btn btn-ink hidden text-sm md:inline-flex">
            レビューを書く
          </Link>
          {user ? (
            <>
              <NavLink
                to="/notifications"
                className="relative flex h-11 w-11 items-center justify-center rounded-full hover:bg-gray-100"
              >
                <span className="sr-only">通知</span>
                <Icon name="bell" size={22} />
                {unread > 0 && (
                  <span className="absolute right-0 top-0 min-w-5 rounded-full bg-accent px-1 text-center text-xs font-bold leading-5 text-white">
                    {unread}
                    <span className="sr-only">件の未読</span>
                  </span>
                )}
              </NavLink>
              <Dropdown
                button={<Avatar name={user.display_name} />}
                buttonLabel="メニュー"
                buttonClassName="flex h-11 w-11 items-center justify-center rounded-full hover:bg-gray-100"
                align="right"
                closeOnSelect
              >
                <div className="flex w-56 flex-col">
                  <Link to="/" className={`${menuItem} md:hidden`}>
                    作品一覧
                  </Link>
                  <Link to="/?sort=needs_review" className={`${menuItem} md:hidden`}>
                    レビューを書く
                  </Link>
                  <Link to="/mypage" className={menuItem}>
                    マイページ（{user.display_name}）
                  </Link>
                  <Link to="/projects/new" className={menuItem}>
                    作品を登録
                  </Link>
                  <button
                    type="button"
                    className={menuItem}
                    onClick={onLogout}
                    disabled={logout.isPending}
                  >
                    ログアウト
                  </button>
                </div>
              </Dropdown>
            </>
          ) : (
            <>
              <NavLink to="/login" className={navClass}>
                ログイン
              </NavLink>
              <Link to="/register" className="btn btn-outline px-4 text-sm">
                登録
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
