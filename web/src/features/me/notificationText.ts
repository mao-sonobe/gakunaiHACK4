/** 通知の種類ごとの印。文と開く先はサーバーが返す */
export function notificationIcon(type: string): string {
  switch (type) {
    case "review.received":
      return "📝";
    case "review.unlocked":
      return "🔓";
    case "update_log.published":
      return "🔧";
    case "review.helpful":
      return "👍";
    case "project.invited":
      return "👥";
    case "project.reminder":
      return "⏰";
    default:
      return "🔔";
  }
}
