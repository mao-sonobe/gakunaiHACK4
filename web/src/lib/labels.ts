import type { OriginType, ProjectSort } from "../api/types";

export const originLabels: Record<OriginType, string> = {
  hackathon: "学内ハッカソン",
  personal: "個人開発",
  class: "授業課題",
  other: "その他",
};

export const sortLabels: Record<ProjectSort, string> = {
  new: "新着",
  needs_review: "レビュー募集中",
  recently_updated: "最近更新された",
};
