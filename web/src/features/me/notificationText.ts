import type { IconName } from "../../components/Icon";

const icons: Record<string, IconName> = {
  "review.received": "note",
  "review.unlocked": "unlock",
  "update_log.published": "wrench",
  "review.helpful": "thumbsUp",
  "project.invited": "users",
  "project.reminder": "clock",
};

/** 通知の種類ごとのアイコン。文と開く先はサーバーが返す */
export function notificationIcon(type: string): IconName {
  return icons[type] ?? "bell";
}
