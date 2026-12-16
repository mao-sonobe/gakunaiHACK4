import { Link } from "react-router-dom";
import { Button } from "../../components/Button";
import { describeNotification } from "../../features/me/notificationText";
import { useMarkRead, useNotifications } from "../../features/me/useMe";
import { relativeTime } from "../../lib/time";

/** S-13 通知 */
export function NotificationsPage() {
  const { data, isPending, error } = useNotifications(true);
  const markRead = useMarkRead();

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-4">
        <h1 className="text-2xl font-bold">通知</h1>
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
        <ul className="flex flex-col divide-y divide-gray-200 rounded border border-gray-300 bg-white">
          {data.items.map((n) => {
            const d = describeNotification(n);
            const unread = n.read_at === null;
            return (
              <li key={n.id}>
                <Link
                  to={d.to}
                  onClick={() => unread && markRead.mutate([n.id])}
                  className={`flex gap-3 p-3 hover:bg-brand-light ${unread ? "font-bold" : ""}`}
                >
                  <span aria-hidden="true">{d.icon}</span>
                  <span className="flex flex-col">
                    <span>
                      {unread && <span className="sr-only">未読：</span>}
                      {d.text}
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
