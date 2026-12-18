import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { ProjectDetail, ThumbnailState } from "../../api/types";
import { toJpeg } from "../../lib/toJpeg";

/** 選んだ画像を縮めて送る。登録した直後（S-06）にも使う */
export async function uploadThumbnail(slug: string, file: Blob): Promise<ThumbnailState> {
  const form = new FormData();
  form.append("image", await toJpeg(file), "thumbnail.jpg");
  return (await api.post<ThumbnailState>(`/projects/${slug}/thumbnail/image`, form)).data;
}

/** 作品のサムネイル（docs/04_api.md の「サムネイル」）。作者が選んだ画像がいちばん優先 */
export function useThumbnail(slug: string) {
  const qc = useQueryClient();
  const onSuccess = (s: ThumbnailState) => {
    qc.setQueryData<ProjectDetail>(["projects", "detail", slug], (p) =>
      p ? { ...p, thumbnail_url: s.thumbnail_url, thumbnail_source: s.source } : p,
    );
    qc.invalidateQueries({ queryKey: ["projects", "list"] });
  };
  const upload = useMutation({
    mutationFn: (file: Blob) => uploadThumbnail(slug, file),
    onSuccess,
  });
  const remove = useMutation({
    mutationFn: async () =>
      (await api.delete<ThumbnailState>(`/projects/${slug}/thumbnail/image`)).data,
    onSuccess,
  });
  const refresh = useMutation({
    mutationFn: async () => (await api.post<ThumbnailState>(`/projects/${slug}/thumbnail`)).data,
    onSuccess,
  });
  return { upload, remove, refresh };
}
