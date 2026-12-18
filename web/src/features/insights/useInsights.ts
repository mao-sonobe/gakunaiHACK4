import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "../../api/client";
import type { HeatmapDevice, Insights, InsightsPeriod } from "../../api/types";

export interface InsightsQuery {
  days: InsightsPeriod;
  path: string | null;
  device: HeatmapDevice;
  /** 付箋の場所に出す画面 */
  pinPath: string | null;
}

/** S-08 のデータタブ。期間やヒートマップの画面を変えても、前の数字を出したまま取り直す */
export function useInsights(slug: string, q: InsightsQuery) {
  return useQuery({
    queryKey: ["insights", slug, q.days, q.path, q.device, q.pinPath],
    queryFn: async () => {
      const params = new URLSearchParams({ days: q.days, device: q.device });
      if (q.path) params.set("path", q.path);
      if (q.pinPath !== null) params.set("pin_path", q.pinPath);
      return (await api.get<Insights>(`/projects/${slug}/insights?${params}`)).data;
    },
    placeholderData: keepPreviousData,
  });
}
