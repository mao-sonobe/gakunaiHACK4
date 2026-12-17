import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { ReviewSession, WidgetSettings } from "../../api/types";

const key = (slug: string) => ["widget", slug];

/** S-07：埋め込みコード、接続状況、許可するオリジン、行動ログのスイッチ */
export function useWidgetSettings(slug: string, enabled = true) {
  return useQuery({
    queryKey: key(slug),
    queryFn: async () => (await api.get<WidgetSettings>(`/projects/${slug}/widget`)).data,
    enabled,
  });
}

/** 設定を変える操作。どれも新しい設定をまるごと返すので、そのままキャッシュに入れる */
export function useWidgetActions(slug: string) {
  const client = useQueryClient();
  const onSuccess = (data: WidgetSettings) => client.setQueryData(key(slug), data);
  return {
    setOrigins: useMutation({
      mutationFn: async (origins: string[]) =>
        (await api.put<WidgetSettings>(`/projects/${slug}/origins`, { origins })).data,
      onSuccess,
    }),
    setTracking: useMutation({
      mutationFn: async (tracking_enabled: boolean) =>
        (await api.patch<WidgetSettings>(`/projects/${slug}/widget`, { tracking_enabled })).data,
      onSuccess,
    }),
    regenerateKey: useMutation({
      mutationFn: async () => (await api.post<WidgetSettings>(`/projects/${slug}/widget-key`)).data,
      onSuccess,
    }),
  };
}

/** 作品の上でレビューを始める。下書きを作り、作品を開くURL（一時トークン付き）をもらう */
export function useStartReviewSession(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await api.post<ReviewSession>(`/projects/${slug}/review-sessions`)).data,
    onSuccess: () => client.invalidateQueries({ queryKey: ["reviews"] }),
  });
}
