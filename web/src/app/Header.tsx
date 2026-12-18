import { Link, NavLink, useNavigate } from "react-router-dom";
import { Avatar } from "../components/Avatar";
import { Dropdown } from "../components/Dropdown";
import { Icon } from "../components/Icon";
import { useLogout, useMe } from "../features/auth/useAuth";
import { NotificationBell } from "../features/home/NotificationBell";
import { usePickTo } from "../features/home/PickSheet";
import { AiConnectButton } from "../features/me/AiConnectMenu";

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center text-sm hover:text-link ${isActive ? "font-bold underline underline-offset-4" : "text-gray-600"}`;
const menuItem =
  "flex min-h-11 w-full items-center rounded px-3 text-left text-sm hover:bg-gray-100";

/** サービスの名前。ロゴと同じく、patch を緑、note を黄にする（ロゴの文字なので、色の対比の決まりの外） */
export function Wordmark() {
  return (
    <span className="tracking-tight">
      <span className="text-[#89c438]">patch</span> <span className="text-[#ffbe24]">note</span>
    </span>
  );
}

/** 左上のアイコンと名前 */
export function ServiceName() {
  return (
    <Link
      to="/"
      aria-label="patch note"
      className="flex min-h-11 items-center gap-2 whitespace-nowrap text-[20px] font-black leading-none sm:text-[30px]"
    >
      <img src="/logo.png" alt="" width={40} height={40} className="h-7 w-7 sm:h-10 sm:w-10" />
      <Wordmark />
    </Link>
  );
}

/** 作品の一覧へはロゴで戻る。ログインしていない人にはタブを出さない */
const tabs = (loggedIn: boolean) =>
  loggedIn
    ? [
        { to: "/supporting", label: "自分でレビューした作品", end: false },
        { to: "/mypage", label: "マイページ", end: false },
      ]
    : [];

/** 共通のヘッダー（docs/05_screens.md の3章、FigmaのA1） */
export function Header() {
  const { data: user } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const pickTo = usePickTo();

  const onLogout = async () => {
    // 先にトップへ移る。守られたページのままログアウトすると、ログイン画面が
    // そのページを覚えてしまい、次にログインした別の人がそこへ移ってしまう
    navigate("/", { replace: true });
    await logout.mutateAsync();
  };

  return (
    <header className="border-b border-gray-200">
      <div className="mx-auto flex h-[67px] max-w-page items-center gap-2 px-4 sm:gap-5">
        <ServiceName />
        {user && (
          // タブは幅が足りる1024px以上で出す（それより狭いときは、アカウントのメニューから開く）
          <nav aria-label="メイン" className="hidden items-center gap-7 lg:flex">
            {tabs(Boolean(user)).map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.end}
                className={(a) => `${navClass(a)} whitespace-nowrap`}
              >
                {t.label}
              </NavLink>
            ))}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-0.5 sm:gap-2">
          <Link
            to={pickTo}
            className="btn btn-ink hidden min-h-[41px] w-[139px] px-2 py-0 text-sm md:inline-flex"
          >
            レビューを書く
          </Link>
          {user && (
            <Link
              to={pickTo}
              aria-label="レビューを書く"
              className="flex size-11 items-center justify-center rounded-full bg-ink text-white md:hidden"
            >
              <Icon name="pen" size={18} />
            </Link>
          )}
          {user ? (
            <>
              <AiConnectButton />
              <NotificationBell />
              <Dropdown
                button={
                  <Avatar
                    name={user.display_name}
                    src={user.avatar_url}
                    affiliation={user.affiliation}
                    popular={user.popular}
                  />
                }
                buttonLabel="メニュー"
                buttonClassName="flex h-11 w-11 items-center justify-center rounded-full hover:bg-gray-100"
                align="right"
                closeOnSelect
              >
                <div className="flex w-56 flex-col">
                  <Link to="/supporting" className={`${menuItem} lg:hidden`}>
                    自分でレビューした作品
                  </Link>
                  <Link to="/account" className={menuItem}>
                    アカウント情報
                  </Link>
                  <Link to="/mypage" className={menuItem}>
                    マイページ（{user.display_name}）
                  </Link>
                  <Link to="/projects/new" className={menuItem}>
                    作品を登録
                  </Link>
                  {user.role === "admin" && (
                    <Link to="/admin" className={menuItem}>
                      運営の画面
                    </Link>
                  )}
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
              <NavLink to="/login" className={(a) => `${navClass(a)} whitespace-nowrap`}>
                ログイン
              </NavLink>
              <Link
                to="/register"
                className="btn btn-outline min-h-[41px] whitespace-nowrap px-4 py-0 text-sm"
              >
                登録
              </Link>
            </>
          )}
        </div>
      </div>
      {/* スマートフォンでは、タブをヘッダーの下に横に並べる */}
      {user && (
        <nav
          aria-label="メイン（スマートフォン）"
          className="flex gap-6 overflow-x-auto px-4 md:hidden"
        >
          {tabs(Boolean(user)).map((t) => (
            <NavLink
              key={t.to}
              to={t.to}
              end={t.end}
              className={({ isActive }) =>
                `flex min-h-11 shrink-0 items-center border-b-2 text-[15px] ${
                  isActive ? "border-ink font-bold" : "border-transparent text-gray-600"
                }`
              }
            >
              {t.label}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  );
}
