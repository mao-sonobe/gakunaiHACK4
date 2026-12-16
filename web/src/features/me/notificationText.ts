import type { AppNotification } from "../../api/types";

/** 通知の文と開く先（docs/05_screens.md の S-13） */
export function describeNotification(n: AppNotification): {
  icon: string;
  text: string;
  to: string;
} {
  const title = n.payload.project_title ?? "作品";
  const slug = n.payload.project_slug;
  switch (n.type) {
    case "review.received":
      return {
        icon: "📝",
        text: `${title}に新しいレビューが届きました（まだ読めないこともあります）`,
        to: slug ? `/projects/${slug}/dashboard` : "/mypage",
      };
    case "update_log.published":
      return {
        icon: "🔧",
        text: `あなたのレビューをもとに${title}が更新されました`,
        to: slug ? `/projects/${slug}` : "/mypage",
      };
    case "review.helpful":
      return {
        icon: "👍",
        text: `${title}へのあなたのレビューに「役に立った」が付きました`,
        to: "/mypage",
      };
    case "project.reminder":
      return {
        icon: "⏰",
        // 日数は設定（reminder.days_since_update）で変わるので、サーバーが入れた値だけを使う
        text: `${title}の最終更新から${n.payload.days !== undefined ? `${n.payload.days}日` : "しばらく"}たちました。届いたレビューを見直してみませんか`,
        to: slug ? `/projects/${slug}/dashboard` : "/mypage",
      };
    default:
      return { icon: "🔔", text: "お知らせがあります", to: "/notifications" };
  }
}
