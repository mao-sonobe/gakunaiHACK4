import { useState } from "react";
import type { Affiliation, AdminUser } from "../../api/types";
import { FormAlert } from "../../components/FormAlert";
import { useMe } from "../../features/auth/useAuth";
import { useAdminUsers, useDeleteUser, useUpdateUser } from "../../features/admin/useAdmin";
import { formMessage } from "../../lib/errors";
import { relativeTime } from "../../lib/time";
import { AdminLayout } from "./AdminLayout";
import { AdminPager } from "./AdminPager";

export const affiliationLabels: Record<Affiliation, string> = {
  campus: "学内",
  alumni: "OB・OG",
  pending: "承認待ち",
};

/** S-18 運営：ユーザー。承認待ちの人の所属を決め、運営の権限を付け外しし、消す */
export function AdminUsersPage() {
  const [q, setQ] = useState("");
  const [affiliation, setAffiliation] = useState<Affiliation | "">("");
  const [page, setPage] = useState(1);
  const { data, isPending, error } = useAdminUsers({
    q,
    affiliation: affiliation || undefined,
    page,
  });
  const update = useUpdateUser();
  const remove = useDeleteUser();
  const { data: me } = useMe();

  return (
    <AdminLayout title="ユーザー">
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="font-bold">名前かメールアドレスで探す</span>
          <input
            type="search"
            className="field w-72"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="font-bold">所属</span>
          <select
            className="field"
            value={affiliation}
            onChange={(e) => {
              setAffiliation(e.target.value as Affiliation | "");
              setPage(1);
            }}
          >
            <option value="">すべて</option>
            <option value="pending">承認待ち</option>
            <option value="campus">学内</option>
            <option value="alumni">OB・OG</option>
          </select>
        </label>
      </div>
      <FormAlert message={formMessage(update.error ?? remove.error)} />
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error || !data ? (
        <FormAlert message={formMessage(error) ?? "ユーザーを読み込めませんでした。"} />
      ) : data.users.length === 0 ? (
        <p>当てはまるユーザーはいません。</p>
      ) : (
        <>
          <p className="text-sm text-gray-600">{data.meta.total}人</p>
          <ul className="card divide-y divide-gray-200">
            {data.users.map((u) => (
              <UserRow
                key={u.id}
                user={u}
                isMe={u.id === me?.id}
                busy={update.isPending || remove.isPending}
                onAffiliation={(a) => update.mutate({ id: u.id, affiliation: a })}
                onRole={(role) => {
                  const msg =
                    role === "admin"
                      ? `${u.display_name}さんを運営にします。運営の画面に入れるようになります。よろしいですか？`
                      : `${u.display_name}さんの運営の権限を外します。よろしいですか？`;
                  if (window.confirm(msg)) update.mutate({ id: u.id, role });
                }}
                onDelete={() => {
                  if (
                    window.confirm(
                      `${u.display_name}さんを消します。ログインできなくなり、元に戻せません。書いたレビューは「退会したユーザー」として残ります。この人だけで作った作品も一緒に消えます。よろしいですか？`,
                    )
                  )
                    remove.mutate(u.id);
                }}
              />
            ))}
          </ul>
          <AdminPager meta={data.meta} onPage={setPage} />
        </>
      )}
    </AdminLayout>
  );
}

function UserRow({
  user: u,
  isMe,
  busy,
  onAffiliation,
  onRole,
  onDelete,
}: {
  user: AdminUser;
  isMe: boolean;
  busy: boolean;
  onAffiliation: (a: Affiliation) => void;
  onRole: (r: "admin" | "member") => void;
  onDelete: () => void;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
      <div className="min-w-0 flex-1">
        <p className="font-bold">
          {u.display_name}
          {u.role === "admin" && (
            <span className="ml-2 rounded bg-ink px-1.5 py-0.5 text-xs text-white">運営</span>
          )}
          {isMe && <span className="ml-2 text-sm font-normal text-gray-600">（自分）</span>}
        </p>
        <p className="truncate text-sm text-gray-600">
          {u.email}
          {!u.email_verified && "（メール未確認）"}
        </p>
        <p className="text-sm text-gray-600">
          作品{u.project_count}・レビュー{u.review_count}件・
          {u.last_login_at
            ? `最後のログイン${relativeTime(u.last_login_at)}`
            : "まだログインしていません"}
        </p>
      </div>
      <label className="flex items-center gap-2 whitespace-nowrap text-sm">
        <span className="font-bold">所属</span>
        <select
          className="field py-2"
          value={u.affiliation}
          disabled={busy}
          onChange={(e) => onAffiliation(e.target.value as Affiliation)}
          aria-label={`${u.display_name}さんの所属`}
        >
          {(Object.keys(affiliationLabels) as Affiliation[]).map((a) => (
            <option key={a} value={a}>
              {affiliationLabels[a]}
            </option>
          ))}
        </select>
      </label>
      {!isMe && (
        <button
          type="button"
          className="btn btn-outline min-h-11 px-4 text-sm"
          disabled={busy}
          onClick={() => onRole(u.role === "admin" ? "member" : "admin")}
        >
          {u.role === "admin" ? "運営から外す" : "運営にする"}
          <span className="sr-only">（{u.display_name}さん）</span>
        </button>
      )}
      {!isMe && (
        <button
          type="button"
          className="btn btn-outline min-h-11 px-4 text-sm text-danger"
          disabled={busy}
          onClick={onDelete}
        >
          消す
          <span className="sr-only">（{u.display_name}さん）</span>
        </button>
      )}
    </li>
  );
}
