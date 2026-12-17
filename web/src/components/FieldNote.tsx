/** 項目名の横の「必須」「任意」 */
export function FieldNote({ required, children }: { required?: boolean; children: string }) {
  return (
    <span
      className={`ml-3 inline-flex h-[21px] items-center px-1.5 align-middle text-[11px] font-bold ${
        required ? "rounded-[4px] bg-ink text-white" : "rounded-full bg-gray-100 text-gray-700"
      }`}
    >
      {children}
    </span>
  );
}
