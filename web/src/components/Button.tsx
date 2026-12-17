import type { ButtonHTMLAttributes } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary";
}

export function Button({ variant = "primary", className = "", ...props }: Props) {
  const base =
    "inline-flex items-center justify-center rounded px-4 py-2 font-medium focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2 disabled:opacity-50";
  const look =
    variant === "primary"
      ? "bg-brand text-white hover:bg-brand-dark"
      : "border border-brand text-brand hover:bg-brand-light";
  return <button className={`${base} ${look} ${className}`} {...props} />;
}
