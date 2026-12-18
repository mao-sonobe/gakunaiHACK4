import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type {
  ImprovementChat,
  Suggestion,
  SuggestionDecision,
  SuggestionItem,
  UpdateLog,
  UpdateLogInput,
} from "../../api/types";

/** 作成中の改善提案を取り直す間隔（docs/04_api.md） */
export const SUGGESTION_POLL_MS = 3000;

const listKey = (slug: string) => ["suggestions", "project", slug];
const oneKey = (id: string) => ["suggestions", "one", id];
const logsKey = (slug: string) => ["update-logs", slug];

export function useSuggestions(slug: string, enabled: boolean) {
  return useQuery({
    queryKey: listKey(slug),
    queryFn: async () => {
      const res = await api.get<Suggestion[]>(`/projects/${slug}/suggestions`);
      const remaining = res.meta?.remaining_today;
      const reason = res.meta?.limit_reason;
      return {
        suggestions: res.data,
        remainingToday: typeof remaining === "number" ? remaining : null,
        serverAi: res.meta?.server_ai === true,
        limitReason: reason === "daily" || reason === "monthly" ? reason : null,
      };
    },
    enabled,
  });
}

export function useRequestSuggestion(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (
        await api.post<{ id: string; status: Suggestion["status"] }>(
          `/projects/${slug}/suggestions`,
        )
      ).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: listKey(slug) }),
  });
}

/** 改善提案1件。作成中のあいだは3秒おきに取り直す */
export function useSuggestion(id: string) {
  return useQuery({
    queryKey: oneKey(id),
    queryFn: async () => (await api.get<Suggestion>(`/suggestions/${id}`)).data,
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return s === "queued" || s === "running" ? SUGGESTION_POLL_MS : false;
    },
  });
}

export function useDecideItem(suggestionId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: SuggestionDecision }) =>
      (await api.patch<SuggestionItem>(`/suggestion-items/${id}`, { decision })).data,
    onSuccess: (item) => {
      qc.setQueryData<Suggestion>(oneKey(suggestionId), (s) =>
        s ? { ...s, items: s.items.map((i) => (i.id === item.id ? item : i)) } : s,
      );
    },
  });
}

export function useUpdateLogs(slug: string, enabled = true) {
  return useQuery({
    queryKey: logsKey(slug),
    queryFn: async () => (await api.get<UpdateLog[]>(`/projects/${slug}/update-logs`)).data,
    enabled,
  });
}

export function useCreateUpdateLog(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateLogInput) => {
      const res = await api.post<{ id: string; notified_reviewers: number }>(
        `/projects/${slug}/update-logs`,
        input,
      );
      return { id: res.data.id, notified: res.data.notified_reviewers };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: logsKey(slug) });
      // 選んだレビューの対応状況が「対応した」になる
      qc.invalidateQueries({ queryKey: ["reviews", "project", slug] });
    },
  });
}

/** AIがMCPで書いた改善の記録の下書き（docs/04_api.md） */
export type UpdateLogDraft = {
  id: string;
  title: string;
  body: string;
  change_url: string | null;
  review_ids: string[];
  /** もとにした付箋。公開すると「直した」になる */
  pin_ids?: string[];
  client_name: string | null;
  created_at: string;
};

export function useUpdateLogDrafts(slug: string) {
  return useQuery({
    queryKey: ["update-log-drafts", slug],
    queryFn: async () =>
      (await api.get<UpdateLogDraft[]>(`/projects/${slug}/update-log-drafts`)).data,
  });
}

export function useDeleteUpdateLogDraft(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/update-log-drafts/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["update-log-drafts", slug] }),
  });
}

const chatsKey = (slug: string) => ["improvement-chats", slug];

/** 作品について自分がAIと話したやり取りの記録。付箋を開いたときだけ読み、付箋の画面ごとに分けて出す */
export function useImprovementChats(slug: string) {
  return useQuery({
    queryKey: chatsKey(slug),
    queryFn: async () =>
      (await api.get<ImprovementChat[]>(`/projects/${slug}/improvement-chats`)).data,
    // AIは別のタブで話すので、戻ってきたら取り直す
    refetchOnWindowFocus: "always",
  });
}

export function useDeleteImprovementChat(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/improvement-chats/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: chatsKey(slug) }),
  });
}
