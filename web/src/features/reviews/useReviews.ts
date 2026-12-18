import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client";
import type {
  AuthorStatus,
  CommunityReview,
  MyReview,
  ProjectReview,
  ProjectSummary,
  ReviewInput,
  UnlockMeta,
  VisitorReview,
} from "../../api/types";

const listKey = (slug: string | undefined) => ["reviews", "project", slug];
export const reviewKey = (id: string | undefined) => ["reviews", "one", id];

/** 作品に届いたレビュー。作者以外が呼ぶと、件数と抜粋だけが返る */
export function useProjectReviews(slug: string | undefined, enabled = true) {
  return useQuery({
    queryKey: listKey(slug),
    queryFn: async () => {
      const res = await api.get<ProjectReview[]>(`/projects/${slug}/reviews`);
      const unlock = (res.meta?.unlock as UnlockMeta | undefined) ?? null;
      return { reviews: res.data, unlock };
    },
    enabled: enabled && slug !== undefined,
  });
}

/** 作者以外向け：届いたレビューの数と、良かったところの冒頭 */
export function useVisitorReviews(slug: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["reviews", "visitor", slug],
    queryFn: async () => {
      const res = await api.get<VisitorReview[]>(`/projects/${slug}/reviews`);
      const count = res.meta?.count;
      return { reviews: res.data, count: typeof count === "number" ? count : res.data.length };
    },
    enabled: enabled && slug !== undefined,
  });
}

/** 作品ページの「みんなのレビュー」（ログインしている作者以外の人。docs/08_business_rules.mdの1.6） */
export function useCommunityReviews(slug: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["reviews", "community", slug],
    queryFn: async () => (await api.get<CommunityReview[]>(`/projects/${slug}/reviews`)).data,
    enabled: enabled && slug !== undefined,
  });
}

/** 下書きを作る。同じ作品の下書きがあれば、サーバーはそれを返す */
function useStartReview(slug: string) {
  return useMutation({
    mutationFn: async () => (await api.post<MyReview>(`/projects/${slug}/reviews`)).data,
  });
}

/**
 * 画面を開いたときに一度だけ下書きを作り、結果を返す。
 * 結果を useMutation の状態ではなく useState に残すのは、開発中の StrictMode が
 * 画面を付け直すと、useMutation が最初の mutate の結果を受け取れなくなるため。
 */
export function useStartedReview(slug: string) {
  const { mutateAsync } = useStartReview(slug);
  const started = useRef(false);
  const [draft, setDraft] = useState<MyReview | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    // StrictMode で2回呼ばれても、下書きを2つ作らない
    if (started.current) return;
    started.current = true;
    mutateAsync().then(setDraft, setError);
  }, [mutateAsync]);

  return { draft, error };
}

export function useReview(id: string | undefined) {
  return useQuery({
    queryKey: reviewKey(id),
    queryFn: async () => (await api.get<MyReview>(`/reviews/${id}`)).data,
    enabled: id !== undefined,
    // 書いている途中で取り直すと、入力中の欄が戻ってしまう
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
}

export function useSaveReview(id: string) {
  return useMutation({
    mutationFn: async (input: ReviewInput) =>
      (await api.patch<MyReview>(`/reviews/${id}`, input)).data,
  });
}

export function useSubmitReview(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api.post<MyReview>(`/reviews/${id}/submit`)).data,
    onSuccess: (review) => {
      qc.setQueryData(reviewKey(id), review);
      // 自分の作品の解放状態と、作品ページの「みんなのレビュー」が変わる
      qc.invalidateQueries({ queryKey: ["reviews", "project"] });
      qc.invalidateQueries({ queryKey: ["reviews", "community"] });
    },
  });
}

/** 提出のあとにすすめる、レビューを待っている作品 */
export function useReviewTargets(enabled: boolean) {
  return useQuery({
    queryKey: ["recommendations", "review-targets"],
    queryFn: async () => (await api.get<ProjectSummary[]>("/recommendations/review-targets")).data,
    enabled,
  });
}

/** 作者が付ける「役に立った」と対応状況 */
export function useReviewFeedback(slug: string) {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: listKey(slug) });
  const helpful = useMutation({
    mutationFn: async ({ id, on }: { id: string; on: boolean }) =>
      on ? api.put(`/reviews/${id}/helpful`) : api.delete(`/reviews/${id}/helpful`),
    onSuccess: refresh,
  });
  const status = useMutation({
    mutationFn: async ({ id, value }: { id: string; value: AuthorStatus }) =>
      api.patch(`/reviews/${id}/author-status`, { author_status: value }),
    onSuccess: refresh,
  });
  // 付箋ごとの「直した」の印。まとめて付けるときは、付箋の数だけ送る
  const fixed = useMutation({
    mutationFn: async ({ ids, on }: { ids: string[]; on: boolean }) =>
      Promise.all(
        ids.map((id) => (on ? api.put(`/pins/${id}/fixed`) : api.delete(`/pins/${id}/fixed`))),
      ),
    onSettled: refresh,
  });
  return { helpful, status, fixed };
}
