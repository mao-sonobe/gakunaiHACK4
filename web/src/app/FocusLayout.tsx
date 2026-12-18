import { useState } from "react";
import { Outlet, useOutletContext } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ServiceName } from "./Header";

export interface FocusStatus {
  text: string;
  done: boolean;
}

/** 上の帯の「patch note｜作品名」に出す作品。作品名を押すと作品のサイトが開く */
export interface FocusWork {
  title: string;
  url: string;
}

interface FocusContext {
  setStatus: (status: FocusStatus | null) => void;
  setWork: (work: FocusWork | null) => void;
}

/** 書くことに集中する画面（S-09）。メニューを出さず、作品名と保存の状態だけを出す */
export function FocusLayout() {
  const [status, setStatus] = useState<FocusStatus | null>(null);
  const [work, setWork] = useState<FocusWork | null>(null);
  return (
    <div className="min-h-screen bg-gray-50 font-sans leading-body text-gray-900">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex h-[67px] max-w-page items-center gap-3 px-4">
          <ServiceName />
          {work && (
            <>
              <span aria-hidden="true" className="text-gray-300">
                ｜
              </span>
              <a
                href={work.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-11 min-w-0 items-center gap-1 font-bold hover:underline"
              >
                <span className="truncate">{work.title}</span>
                <Icon name="external" size={13} />
              </a>
            </>
          )}
          <p
            aria-live="polite"
            className="-mr-[7px] ml-auto flex shrink-0 items-center gap-1.5 text-sm font-normal text-gray-600"
          >
            {status?.done && <Icon name="check" size={14} />}
            {status?.text}
          </p>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-page px-4 pb-24 pt-[33px]">
        <Outlet context={{ setStatus, setWork } satisfies FocusContext} />
      </main>
    </div>
  );
}

export const useFocusStatus = () => useOutletContext<FocusContext>().setStatus;
export const useFocusWork = () => useOutletContext<FocusContext>().setWork;
