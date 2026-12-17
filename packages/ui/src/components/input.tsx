import type { InputHTMLAttributes } from "react";
import { formControlClassName } from "../lib/form-control";
import { cn } from "../lib/utils";

export function Input({
  className,
  type,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      data-slot="input"
      type={type}
      className={cn(formControlClassName, "flex min-h-11 py-2", className)}
      {...props}
    />
  );
}
