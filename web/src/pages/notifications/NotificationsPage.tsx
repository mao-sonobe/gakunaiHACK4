import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Button } from "../../components/Button";
import { notificationIcon } from "../../features/me/notificationText";
import { useMarkRead, useNotifications } from "../../features/me/useMe";
import { relativeTime } from "../../lib/time";

/** S-13 通知 */
export function NotificationsPage() {
  const { data, isPending, error } = useNotifications(true);
  const markRead = useMarkRead();

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold">通知</h1>
        {data && data.unread > 0 && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => markRead.mutate(undefined)}
            disabled={markRead.isPending}
          >
            すべて既読にする
          </Button>
        )}
      </header>
      {isPending ? (
        <p>読み込んでいます</p>
      ) : error ? (
        <p role="alert" className="text-danger">
          通知を読み込めませんでした。
        </p>
      ) : data.items.length === 0 ? (
        <p>まだ通知はありません。</p>
      ) : (
        <ul className="flex flex-col card divide-y divide-gray-200 overflow-hidden">
          {data.items.map((n) => {
            const unread = !n.read;
            return (
              <li key={n.id}>
                <Link
                  to={n.link}
                  onClick={() => unread && markRead.mutate([n.id])}
                  className={`flex gap-4 p-4 hover:bg-gray-50 ${unread ? "font-bold" : ""}`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${unread ? "bg-note" : "bg-gray-100"}`}
                  >
                    <Icon name={notificationIcon(n.type)} size={18} />
                  </span>
                  <span className="flex flex-col">
                    <span>
                      {unread && <span className="sr-only">未読：</span>}
                      {n.text}
                    </span>
                    <span className="text-sm font-normal text-gray-600">
                      {relativeTime(n.created_at)}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
