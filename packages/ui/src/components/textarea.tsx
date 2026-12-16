import type { TextareaHTMLAttributes } from "react";
import { formControlClassName } from "../lib/form-control";
import { cn } from "../lib/utils";

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(formControlClassName, "flex min-h-24 py-2.5", className)}
      {...props}
    />
  );
}
