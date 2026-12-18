import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type {
  AdminDashboard,
  AdminProject,
  AdminReport,
  AdminSetting,
  AdminUser,
  Affiliation,
  PageMeta,
  Role,
} from "../../api/types";

/** S-17 の数字。サーバーが計算した結果をしばらく使い回すので、取り直しは「計算し直す」で */
export function useAdminDashboard() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: async () => (await api.get<AdminDashboard>("/admin/dashboard")).data,
    staleTime: 5 * 60 * 1000,
  });
  const refresh = useMutation({
    mutationFn: async () => (await api.get<AdminDashboard>("/admin/dashboard?refresh=1")).data,
    onSuccess: (d) => qc.setQueryData(["admin", "dashboard"], d),
  });
  return { ...query, refresh };
}

export function useAdminReports(status: "open" | "resolved") {
  return useQuery({
    queryKey: ["admin", "reports", status],
    queryFn: async () => (await api.get<AdminReport[]>(`/admin/reports?status=${status}`)).data,
  });
}

/** 通報への対応。hidden：レビューを隠す、kept：そのまま残す */
export function useResolveReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, resolution }: { id: string; resolution: "hidden" | "kept" }) =>
      api.patch(`/admin/reports/${id}`, { resolution }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "reports"] }),
  });
}

/** 隠したレビューを戻す、通報なしで隠す */
export function useSetReviewStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status }: { id: string; status: "submitted" | "hidden" }) =>
      api.patch(`/admin/reviews/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "reports"] }),
  });
}

const query = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `?${s}` : "";
};

export function useAdminUsers(params: { q: string; affiliation?: Affiliation; page: number }) {
  return useQuery({
    queryKey: ["admin", "users", params],
    queryFn: async () => {
      const res = await api.get<AdminUser[]>(`/admin/users${query(params)}`);
      return { users: res.data, meta: res.meta as unknown as PageMeta };
    },
    placeholderData: (prev) => prev,
  });
}

export function useUpdateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: { id: string; role?: Role; affiliation?: Affiliation }) =>
      api.patch(`/admin/users/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "users"] }),
  });
}

/** 運営がユーザーを消す。その人だけで作った作品も消えるので、作品の一覧も読み直す */
export function useDeleteUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api.delete<{ deleted_projects: number }>(`/admin/users/${id}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useAdminProjects(params: {
  q: string;
  visibility?: "public" | "private";
  page: number;
}) {
  return useQuery({
    queryKey: ["admin", "projects", params],
    queryFn: async () => {
      const res = await api.get<AdminProject[]>(`/admin/projects${query(params)}`);
      return { projects: res.data, meta: res.meta as unknown as PageMeta };
    },
    placeholderData: (prev) => prev,
  });
}

export function useUpdateProjectVisibility() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, visibility }: { id: string; visibility: "public" | "private" }) =>
      api.patch(`/admin/projects/${id}`, { visibility }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "projects"] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

/** 運営が作品を消す。届いたレビューは残る */
export function useDeleteProject() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => api.delete(`/admin/projects/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin"] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}

export function useAdminSettings() {
  return useQuery({
    queryKey: ["admin", "settings"],
    queryFn: async () => (await api.get<AdminSetting[]>("/admin/settings")).data,
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (values: Record<string, AdminSetting["value"]>) =>
      (await api.patch<AdminSetting[]>("/admin/settings", values)).data,
    onSuccess: (d) => qc.setQueryData(["admin", "settings"], d),
  });
}
