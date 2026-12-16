import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type {
  AppNotification,
  MyProject,
  MyReviewSummary,
  ProfileInput,
  User,
} from "../../api/types";
import { meKey } from "../auth/useAuth";

export function useMyProjects() {
  return useQuery({
    queryKey: ["me", "projects"],
    queryFn: async () => (await api.get<MyProject[]>("/me/projects")).data,
  });
}

export function useMyReviews() {
  return useQuery({
    queryKey: ["me", "reviews"],
    queryFn: async () => (await api.get<MyReviewSummary[]>("/me/reviews")).data,
  });
}

export function useSaveProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: ProfileInput) => (await api.patch<User>("/me", input)).data,
    onSuccess: (user) => qc.setQueryData(meKey, user),
  });
}

const notificationsKey = ["notifications"];

/** 通知の一覧と未読の数。ヘッダーでも使うので、1分ごとに取り直す */
export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: async () => {
      const res = await api.get<AppNotification[]>("/notifications");
      const unread = res.meta?.unread_count;
      return {
        items: res.data,
        unread:
          typeof unread === "number" ? unread : res.data.filter((n) => n.read_at === null).length,
      };
    },
    enabled,
    refetchInterval: 60_000,
  });
}

/** ids を渡すとそれだけ、渡さなければすべてを既読にする */
export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids?: string[]) =>
      api.post<void>("/notifications/read", ids ? { ids } : { all: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: notificationsKey }),
  });
}
