/** フォーム全体のエラー。読み上げソフトにもすぐ伝える */
export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded border border-danger bg-danger-light px-3 py-2 text-danger"
    >
      {message}
    </div>
  );
}
