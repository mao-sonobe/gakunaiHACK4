import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { ReviewSession } from "../../api/types";

/** 作品の上でレビューを始める。下書きを作り、作品を開くURL（一時トークン付き）をもらう */
export function useStartReviewSession(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await api.post<ReviewSession>(`/projects/${slug}/review-sessions`)).data,
    onSuccess: () => client.invalidateQueries({ queryKey: ["reviews"] }),
  });
}
