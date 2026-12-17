/** 項目名の横の「必須」「任意」 */
export function FieldNote({ required, children }: { required?: boolean; children: string }) {
  return (
    <span
      className={`ml-2 inline-block rounded-[4px] px-1.5 py-0.5 align-middle text-xs font-bold ${
        required ? "bg-ink text-white" : "bg-gray-100 text-gray-700"
      }`}
    >
      {children}
    </span>
  );
}
