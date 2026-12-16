import type { ButtonHTMLAttributes } from "react";

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary";
}

export function Button({ variant = "primary", className = "", ...props }: Props) {
  const look = variant === "primary" ? "btn-brand" : "btn-outline";
  return <button className={`btn ${look} ${className}`} {...props} />;
}
