import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Dropdown } from "../../components/Dropdown";
import { Icon, type IconName } from "../../components/Icon";
import { relativeTime } from "../../lib/time";
import { useMarkRead, useMyUnlockStatus, useNotifications } from "../me/useMe";
import { usePickTo } from "./PickSheet";

/** 吹き出しで並べる数。ほかは通知の画面（S-13）で見る */
const SHOW = 5;

/**
 * ヘッダーのベル。押すと、ベルの下に通知の一覧が吹き出しで開く
 * （docs/05_screens.md の S-01「通知の一覧」、FigmaのA1「通知を開いた」）
 */
export function NotificationBell() {
  const notifications = useNotifications(true);
  const unread = notifications.data?.unread ?? 0;
  const markRead = useMarkRead();
  // 中身は開いているあいだだけ作る（読めないレビューの数も、そのときに取る）
  const [open, setOpen] = useState(false);

  return (
    <Dropdown
      button={
        <>
          <Icon name="bell" size={22} />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute right-[3px] top-1.5 min-w-[18px] rounded-full bg-accent px-1 text-center text-[10px] font-bold leading-[17px] text-white"
            >
              {unread}
            </span>
          )}
        </>
      }
      buttonLabel={unread > 0 ? `通知（未読${unread}件）` : "通知"}
      buttonClassName="relative flex h-11 w-11 items-center justify-center rounded-full hover:bg-gray-100 aria-expanded:bg-[#edebe3]"
      panelClassName="w-[min(360px,calc(100vw-2rem))] rounded-[14px] border border-gray-200 bg-white px-4 pb-4 pt-3.5 shadow-[0_8px_24px_rgba(0,0,0,0.16)]"
      align="right"
      closeOnSelect
      onOpenChange={(next) => {
        setOpen(next);
        // 開いたら既読にする
        if (next && unread > 0) markRead.mutate(undefined);
      }}
    >
      {open && <NotificationPanel items={notifications.data?.items ?? []} />}
    </Dropdown>
  );
}

function NotificationPanel({
  items,
}: {
  items: { id: string; text: string; link: string; created_at: string }[];
}) {
  const { data: unlock } = useMyUnlockStatus();
  const locked = unlock?.find((s) => s.locked_count > 0);
  const pickTo = usePickTo();

  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[15px] font-bold">通知</p>
      {locked && (
        <>
          <Bubble icon="lock">
            「{locked.project_title}」に、まだ読めないレビューが{locked.locked_count}
            件届いています。
          </Bubble>
          {locked.next_action && <Bubble icon="lock">{locked.next_action}</Bubble>}
          <Link to={pickTo} className="btn btn-ink min-h-[46px] w-full text-[15px]">
            レビューを書いて読む
          </Link>
        </>
      )}
      {items.length === 0 && !locked && (
        <p className="text-sm text-gray-600">新しい通知はありません。</p>
      )}
      {items.length > 0 && (
        <ul className="flex flex-col gap-2.5">
          {items.slice(0, SHOW).map((n) => (
            <li key={n.id}>
              <Bubble icon="bell" time={relativeTime(n.created_at)} to={n.link}>
                {n.text}
              </Bubble>
            </li>
          ))}
        </ul>
      )}
      <Link to="/notifications" className="link self-start text-sm">
        すべての通知を見る
      </Link>
    </div>
  );
}

/** チャットのような吹き出し（左上の角だけ小さく丸める） */
function Bubble({
  icon,
  time,
  to,
  children,
}: {
  icon: IconName;
  time?: string;
  to?: string;
  children: ReactNode;
}) {
  const face = (
    <span className="block rounded-[12px] rounded-tl-[4px] bg-[#f5f2eb] px-3 py-[9px] text-[13px] leading-[1.6]">
      {children}
    </span>
  );
  return (
    <div className="flex items-start gap-2">
      <span className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-note">
        <Icon name={icon} size={14} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        {to ? (
          <Link to={to} className="hover:opacity-80">
            {face}
          </Link>
        ) : (
          face
        )}
        {time && <span className="text-[11px] text-gray-600">{time}</span>}
      </div>
    </div>
  );
}
