import { useState } from "react";
import { Outlet, useOutletContext } from "react-router-dom";
import { Icon } from "../components/Icon";
import { ServiceName } from "./Header";

type SetStatus = (status: FocusStatus | null) => void;
export interface FocusStatus {
  text: string;
  done: boolean;
}

/** 書くことに集中する画面（S-09）。メニューを出さず、右上に保存の状態だけを出す */
export function FocusLayout() {
  const [status, setStatus] = useState<FocusStatus | null>(null);
  return (
    <div className="min-h-screen bg-gray-50 font-sans leading-body text-gray-900">
      <header className="border-b border-gray-200">
        <div className="mx-auto flex h-[67px] max-w-page items-center justify-between gap-3 px-4">
          <ServiceName />
          <p
            aria-live="polite"
            className="-mr-[7px] flex items-center gap-1.5 text-sm font-normal text-gray-600"
          >
            {status?.done && <Icon name="check" size={14} />}
            {status?.text}
          </p>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-page px-4 pb-24 pt-[33px]">
        <Outlet context={setStatus} />
      </main>
    </div>
  );
}

export const useFocusStatus = () => useOutletContext<SetStatus>();
