import { useState } from "react";
import { Button } from "./Button";

/** 押すと文をコピーし、できたかどうかを横に出す */
export function CopyButton({ text, label = "コピー" }: { text: string; label?: string }) {
  const [message, setMessage] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("コピーしました");
    } catch {
      setMessage("コピーできませんでした。文を選んでコピーしてください");
    }
  };

  return (
    <>
      <Button type="button" variant="secondary" onClick={() => void copy()}>
        {label}
      </Button>
      <span aria-live="polite" className="text-sm">
        {message}
      </span>
    </>
  );
}
