import { useEffect, type ReactNode } from "react";

/**
 * 画面の下から出す欄（スマートフォンの枠の形。docs/05_screens.md の S-19）。
 * 重なりの順番は z-30。浮かべたボタン（z-10）より上に出す
 */
export function BottomSheet({
  label,
  onClose,
  backdrop = false,
  children,
}: {
  label: string;
  onClose: () => void;
  /** 後ろを暗くし、押すと閉じる（メニューのとき） */
  backdrop?: boolean;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      {backdrop && (
        <button
          type="button"
          aria-label="閉じる"
          tabIndex={-1}
          onClick={onClose}
          className="fixed inset-0 z-30 bg-black/30"
        />
      )}
      <section
        role="dialog"
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-30 flex max-h-[70dvh] flex-col gap-2 overflow-y-auto rounded-t-2xl bg-white px-3 pt-2 shadow-[0_-8px_24px_rgba(0,0,0,0.15)]"
        style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
      >
        <span aria-hidden="true" className="mx-auto mb-1 h-1 w-10 rounded-full bg-gray-300" />
        {children}
      </section>
    </>
  );
}
