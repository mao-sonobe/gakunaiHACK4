import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type {
  AppNotification,
  MyReviewStats,
  MyReviewSummary,
  MyUnlockStatus,
} from "../../api/types";

/** 自分の作品ごとの解放状況 */
export function useMyUnlockStatus() {
  return useQuery({
    queryKey: ["me", "unlock-status"],
    queryFn: async () => (await api.get<MyUnlockStatus[]>("/me/unlock-status")).data,
  });
}

export function useMyReviews() {
  return useQuery({
    queryKey: ["me", "reviews"],
    queryFn: async () => {
      const res = await api.get<MyReviewSummary[]>("/me/reviews");
      return { reviews: res.data, stats: (res.meta as MyReviewStats | undefined) ?? null };
    },
  });
}

const notificationsKey = ["notifications"];
type NotificationList = { items: AppNotification[]; unread: number };

/** 通知の一覧と未読の数。ヘッダーでも使うので、1分ごとに取り直す */
export function useNotifications(enabled: boolean) {
  return useQuery({
    queryKey: notificationsKey,
    queryFn: async (): Promise<NotificationList> => {
      const res = await api.get<AppNotification[]>("/notifications");
      const unread = res.meta?.unread_count;
      return {
        items: res.data,
        unread: typeof unread === "number" ? unread : res.data.filter((n) => !n.read).length,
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
      (await api.post<{ unread_count: number }>("/notifications/read", ids ? { ids } : {})).data,
    onSuccess: ({ unread_count }, ids) => {
      qc.setQueryData<NotificationList>(notificationsKey, (old) =>
        old
          ? {
              unread: unread_count,
              items: old.items.map((n) =>
                ids === undefined || ids.includes(n.id) ? { ...n, read: true } : n,
              ),
            }
          : old,
      );
    },
  });
}
