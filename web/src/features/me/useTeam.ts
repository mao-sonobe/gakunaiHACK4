import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { ProjectDetail } from "../../api/types";

// チームの招待（docs/04_api.md の「チームの招待」、決まりは docs/08_business_rules.md の3.1）

export type TeamRole = "owner" | "member";

export interface TeamMember {
  id: string;
  display_name: string;
  role: TeamRole;
}

/** GET /projects/{slug} のうち、チームの欄で使うところ。members には role が入る */
export type TeamProject = Omit<ProjectDetail, "members"> & { members: TeamMember[] };

/** GET /projects/{slug}/invites の1件 */
export interface PendingInvite {
  id: string;
  email: string;
  invited_by: { id: string; display_name: string } | null;
  expires_at: string;
}

/** GET /invites/{token} の data */
export interface InvitePreview {
  status: "usable" | "expired" | "accepted";
  project: { slug: string; title: string } | null;
  invited_by: { display_name: string } | null;
  expires_at: string;
  matches_you: boolean | null;
}

const teamKey = (slug: string) => ["team", slug] as const;
const invitesKey = (slug: string) => ["team", slug, "invites"] as const;

export function useTeam(slug: string) {
  return useQuery({
    queryKey: teamKey(slug),
    queryFn: async () => (await api.get<TeamProject>(`/projects/${slug}`)).data,
  });
}

/** 招待中の一覧と人数の上限（meta.max_members）。見られるのは owner だけ */
export function usePendingInvites(slug: string, enabled: boolean) {
  return useQuery({
    queryKey: invitesKey(slug),
    queryFn: async () => {
      const res = await api.get<PendingInvite[]>(`/projects/${slug}/invites`);
      const max = res.meta?.max_members;
      return { invites: res.data, maxMembers: typeof max === "number" ? max : null };
    },
    enabled,
  });
}

export function useInvite(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (email: string) =>
      (
        await api.post<{ id: string; email: string; expires_at: string }>(
          `/projects/${slug}/invites`,
          { email },
        )
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: invitesKey(slug) }),
  });
}

export function useCancelInvite(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/projects/${slug}/invites/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: invitesKey(slug) }),
  });
}

export function useRemoveMember(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.delete<void>(`/projects/${slug}/members/${userId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: teamKey(slug) }),
  });
}

/** 自分で抜ける。抜けたら自分の作品の一覧も取り直す */
export function useLeaveTeam(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.delete<void>(`/projects/${slug}/members/me`),
    onSuccess: () => {
      qc.removeQueries({ queryKey: teamKey(slug) });
      return qc.invalidateQueries({ queryKey: ["me", "unlock-status"] });
    },
  });
}

export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: ["invite", token],
    queryFn: async () => (await api.get<InvitePreview>(`/invites/${token}`)).data,
  });
}

export function useAcceptInvite(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.post<{ slug: string }>(`/invites/${token}/accept`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["me"] }),
  });
}
