import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { AlumniApplication, PageMeta, User } from "../../api/types";
import { meKey } from "../auth/useAuth";

/** 学内の確認とOB・OGの申請（docs/04_api.md） */
const appKey = ["me", "alumni-application"] as const;

export function useMyAlumniApplication(enabled: boolean) {
  return useQuery({
    queryKey: appKey,
    queryFn: async () => (await api.get<AlumniApplication | null>("/me/alumni-application")).data,
    enabled,
  });
}

export function useSendCampusVerification() {
  return useMutation({
    mutationFn: async (email: string) =>
      (await api.post<{ email: string; expires_at: string }>("/me/campus-verification", { email }))
        .data,
  });
}

export function useConfirmCampus() {
  const qc = useQueryClient();
  return useMutation({
    // ログインしていなければ、名前と学内になったことだけが返る
    mutationFn: async (token: string) =>
      (
        await api.post<{ user: Pick<User, "display_name" | "affiliation"> & Partial<User> }>(
          "/campus-verification/confirm",
          { token },
        )
      ).data.user,
    onSuccess: (user) =>
      qc.setQueryData(meKey, (prev: User | null | undefined) =>
        prev ? { ...prev, ...user } : prev,
      ),
  });
}

export function useApplyAlumni() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { alumni_name: string; graduation_year: number }) =>
      (await api.post<AlumniApplication>("/me/alumni-application", body)).data,
    onSuccess: (app) => qc.setQueryData(appKey, app),
  });
}

export function useAdminAlumniApplications(status: "pending" | "approved" | "rejected") {
  return useQuery({
    queryKey: ["admin", "alumni", status],
    queryFn: async () => {
      const res = await api.get<AlumniApplication[]>(`/admin/alumni-applications?status=${status}`);
      return { items: res.data, meta: res.meta as unknown as PageMeta };
    },
  });
}

export function useDecideAlumni() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason?: string }) =>
      reason === undefined
        ? api.post(`/admin/alumni-applications/${id}/approve`)
        : api.post(`/admin/alumni-applications/${id}/reject`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "alumni"] }),
  });
}
