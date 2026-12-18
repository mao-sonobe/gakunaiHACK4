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
  /** 送る前の付箋の文を直す。場所と写真はそのまま */
  const edit = useMutation({
    mutationFn: ({ id, comment }: { id: string; comment: string }) =>
      api.patch(`/reviews/${reviewId}/pins/${id}`, { comment }),
    onSuccess: refresh,
  });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => api.put(`/reviews/${reviewId}/pins/order`, { ids }),
    // 失敗しても取り直し、サーバーにある順に戻す
    onSettled: refresh,
  });
  /**
   * 貼った付箋を、作品の上の別の場所に貼り直す。場所を変えるAPIはないので、
   * 同じ文で新しく貼り、元の付箋をはがし、並びを元の位置に戻す
   */
  const relocate = useMutation({
    mutationFn: async ({ from, ids, shot, ...pin }: NewPin & { from: string; ids: string[] }) => {
      const { id } = (await api.post<{ id: string }>(`/reviews/${reviewId}/pins`, pin)).data;
      if (shot) {
        const form = new FormData();
        form.append("image", shot, "pin.jpg");
        await api.post(`/reviews/${reviewId}/pins/${id}/screenshot`, form).catch(() => undefined);
      }
      await api.delete(`/reviews/${reviewId}/pins/${from}`);
      await api.put(`/reviews/${reviewId}/pins/order`, {
        ids: ids.map((x) => (x === from ? id : x)),
      });
    },
    onSettled: refresh,
  });
  return { add, edit, remove, reorder, relocate };
}
