import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

const tabs = [
  { to: "/admin", label: "ダッシュボード", end: true },
  { to: "/admin/reports", label: "通報", end: false },
  { to: "/admin/users", label: "ユーザー", end: false },
  { to: "/admin/alumni", label: "OB・OGの申請", end: false },
  { to: "/admin/projects", label: "作品", end: false },
  { to: "/admin/settings", label: "設定", end: false },
];

/** 運営の画面の共通の見出しとタブ */
export function AdminLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p className="text-sm font-bold text-gray-600">運営</p>
        <h1 className="text-2xl font-extrabold">{title}</h1>
        <nav aria-label="運営の画面">
          <ul className="flex flex-wrap gap-2 border-b border-gray-200">
            {tabs.map((t) => (
              <li key={t.to}>
                <NavLink
                  to={t.to}
                  end={t.end}
                  className={({ isActive }) =>
                    `flex min-h-11 items-center border-b-2 px-3 font-bold ${
                      isActive
                        ? "border-ink text-ink"
                        : "border-transparent text-gray-600 hover:text-ink"
                    }`
                  }
                >
                  {t.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      {children}
    </div>
  );
}
