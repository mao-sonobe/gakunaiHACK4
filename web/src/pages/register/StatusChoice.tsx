export type SignupStatus = "student" | "alumni";

const options: { value: SignupStatus; label: string }[] = [
  { value: "student", label: "在学中" },
  { value: "alumni", label: "卒業した" },
];

/** S-04、S-12の所属：在学中か卒業したかの切り替え。選んでいるほうを黒く塗る */
export function StatusChoice({
  value,
  onChange,
}: {
  value: SignupStatus;
  onChange: (v: SignupStatus) => void;
}) {
  return (
    <div role="radiogroup" aria-label="在学中か卒業したか" className="grid grid-cols-2 gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 rounded-full border-2 border-ink font-bold ${value === o.value ? "bg-ink text-white" : "bg-white text-ink"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
