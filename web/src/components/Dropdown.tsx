import { useEffect, useId, useRef, useState, type ReactNode } from "react";

interface Props {
  button: ReactNode;
  /** 見える文字だけでは何のボタンか分からないときに付ける */
  buttonLabel?: string;
  buttonClassName: string;
  /** 中のリンクやボタンを押したら閉じる（メニュー）。絞り込みは開いたままにする */
  closeOnSelect?: boolean;
  align?: "left" | "right";
  /** 開く板の形を変えるとき（通知の一覧など） */
  panelClassName?: string;
  /** 開いたとき、閉じたとき */
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}

/** 押すと開く小さなパネル。外を押す、Escキー、フォーカスが外に出ると閉じる */
export function Dropdown({
  button,
  buttonLabel,
  buttonClassName,
  closeOnSelect = false,
  align = "left",
  panelClassName = "rounded-lg border border-gray-200 bg-white p-2 shadow-lg",
  onOpenChange,
  children,
}: Props) {
  const [open, setOpen] = useState(false);
  const changed = useRef(onOpenChange);
  changed.current = onOpenChange;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    changed.current?.(open);
  }, [open]);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onBlur={(e) => {
        if (e.relatedTarget && !root.current?.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label={buttonLabel}
        className={buttonClassName}
        onClick={() => setOpen((v) => !v)}
      >
        {button}
      </button>
      <div
        id={id}
        className={`${open ? "block" : "hidden"} absolute top-full z-20 mt-2 ${panelClassName} ${
          align === "right" ? "right-0" : "left-0"
        }`}
        onClick={
          closeOnSelect
            ? (e) => (e.target as HTMLElement).closest("a,button") && setOpen(false)
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}
