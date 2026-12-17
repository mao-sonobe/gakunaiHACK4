import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { MyReview } from "../../api/types";
import { reviewKey } from "../reviews/useReviews";

export interface NewPin {
  comment: string;
  /** レビュアーが書いた画面のパス。枠の中の画面は読めないため */
  /** 書かなければ、登録してある作品のURLになる */
  page_path?: string;
  page_xy: [number, number];
  viewport: [number, number];
  shot: Blob | null;
}

/** 枠の中に出した作品に、上から貼る付箋（docs/04_api.md の POST /reviews/{id}/pins） */
export function useOverlayPins(reviewId: string) {
  const qc = useQueryClient();
  const refresh = async () => {
    const review = (await api.get<MyReview>(`/reviews/${reviewId}`)).data;
    qc.setQueryData(reviewKey(reviewId), review);
  };
  const add = useMutation({
    /** 返す値は、写真も残せたか。写真だけ失敗したときは、付箋は残す */
    mutationFn: async ({ shot, ...pin }: NewPin) => {
      const { id } = (await api.post<{ id: string }>(`/reviews/${reviewId}/pins`, pin)).data;
      if (!shot) return true;
      const form = new FormData();
      form.append("image", shot, "pin.jpg");
      return api.post(`/reviews/${reviewId}/pins/${id}/screenshot`, form).then(
        () => true,
        () => false,
      );
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (pinId: string) => api.delete(`/reviews/${reviewId}/pins/${pinId}`),
    onSuccess: refresh,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.put(`/reviews/${reviewId}/pins/order`, { ids }),
    // 失敗しても取り直し、サーバーにある順に戻す
    onSettled: refresh,
  });
  return { add, remove, reorder };
}
