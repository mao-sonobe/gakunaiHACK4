import { useState } from "react";
import type { AlumniApplication } from "../../api/types";
import { Button } from "../../components/Button";
import { FormAlert } from "../../components/FormAlert";
import { useAdminAlumniApplications, useDecideAlumni } from "../../features/me/useAffiliation";
import { fieldErrors, formMessage } from "../../lib/errors";
import { AdminLayout } from "./AdminLayout";

type Status = "pending" | "approved" | "rejected";
const statusLabels: Record<Status, string> = {
  pending: "まだ審査していない",
  approved: "承認した",
  rejected: "断った",
};

/** S-18 運営：OB・OGの申請 */
export function AdminAlumniPage() {
  const [status, setStatus] = useState<Status>("pending");
  const { data, isPending } = useAdminAlumniApplications(status);
  const decide = useDecideAlumni();
  const [rejecting, setRejecting] = useState<AlumniApplication | null>(null);

  return (
    <AdminLayout title="OB・OGの申請">
      <div role="group" aria-label="絞り込み" className="flex flex-wrap gap-2">
        {(Object.keys(statusLabels) as Status[]).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={`min-h-11 rounded-full border-2 border-ink px-4 font-bold ${status === s ? "bg-ink text-white" : "bg-white"}`}
          >
            {statusLabels[s]}
          </button>
        ))}
      </div>
      <FormAlert message={rejecting ? null : formMessage(decide.error)} />
      {isPending ? (
        <p>読み込んでいます</p>
      ) : !data || data.items.length === 0 ? (
        <p>申請はありません</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {data.items.map((a) => (
            <li key={a.id} className="card flex flex-col gap-3 p-4 md:flex-row md:items-center">
              <div className="flex-1">
                <p className="font-bold">
                  {a.user?.display_name}
                  <span className="ml-2 text-sm font-normal">{a.user?.email}</span>
                </p>
                <p>
                  名前：{a.name}、卒業年度：{a.graduation_year}年、申請日：
                  {a.created_at.slice(0, 10)}
                </p>
                {a.reject_reason && <p className="text-sm">理由：{a.reject_reason}</p>}
              </div>
              {a.status === "pending" && (
                <div className="flex gap-2">
                  <Button onClick={() => decide.mutate({ id: a.id })} disabled={decide.isPending}>
                    承認する
                  </Button>
                  <Button variant="secondary" onClick={() => setRejecting(a)}>
                    断る
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {rejecting && <RejectDialog app={rejecting} onClose={() => setRejecting(null)} />}
    </AdminLayout>
  );
}

function RejectDialog({ app, onClose }: { app: AlumniApplication; onClose: () => void }) {
  const decide = useDecideAlumni();
  const [reason, setReason] = useState("");
  const errors = fieldErrors(decide.error);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reject-title"
        className="card flex w-full max-w-md flex-col gap-3 p-5"
      >
        <h2 id="reject-title" className="text-lg font-black">
          {app.user?.display_name}さんの申請を断りますか？
        </h2>
        <label htmlFor="reject-reason" className="font-bold">
          断る理由（本人に見せます）
        </label>
        <textarea
          id="reject-reason"
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={errors.reason ? true : undefined}
          className="rounded-xl border-2 border-ink p-2"
        />
        {errors.reason && <p className="text-danger">{errors.reason}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            やめる
          </Button>
          <Button
            onClick={() => decide.mutate({ id: app.id, reason }, { onSuccess: onClose })}
            disabled={decide.isPending}
          >
            断る
          </Button>
        </div>
      </div>
    </div>
  );
}
