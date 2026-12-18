import type { OriginType, ProjectReason, ProjectSort } from "../api/types";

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
  recommended: "おすすめ",
};

/** 作品カードの理由のラベル（docs/05_screens.md の S-01） */
export const reasonLabels: Record<NonNullable<ProjectReason>, string> = {
  no_reviews: "まだレビューがありません",
  improving: "レビューをもとに直しています",
};
