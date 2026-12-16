import { Badge } from "@conpaws/ui/components/badge";
import {
  buttonVariants,
  Button as UiButton,
} from "@conpaws/ui/components/button";
import { Card, CardContent, cardClassName } from "@conpaws/ui/components/card";
import { Input } from "@conpaws/ui/components/input";
import { Textarea } from "@conpaws/ui/components/textarea";
import { formControlClassName } from "@conpaws/ui/lib/form-control";
import { cn } from "@conpaws/ui/lib/utils";
import {
  Archive,
  CalendarDays,
  ChevronDown,
  CircleCheck,
  Pencil,
} from "lucide-react";
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { useId } from "react";

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-col gap-4 @min-[38em]/page:flex-row @min-[38em]/page:items-end @min-[38em]/page:justify-between">
      <div className="min-w-0">
        {eyebrow ? (
          <p className="mb-2 text-[0.6875rem] font-bold uppercase tracking-[0.16em] text-foreground">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display text-xl font-bold leading-tight tracking-tight text-balance text-foreground @min-[10em]/page:text-[1.375rem] @min-[20em]/page:text-3xl @min-[38em]/page:text-[2.125rem]">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[0.9375rem] leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      {action ? (
        <div className="max-w-full shrink-0 @max-[38em]/page:*:w-full">
          {action}
        </div>
      ) : null}
    </div>
  );
}

export function Button({
  children,
  href,
  variant = "primary",
  type,
  disabled,
  className,
}: {
  children: ReactNode;
  href?: string;
  variant?: "primary" | "secondary" | "quiet";
  type?: "submit" | "button";
  disabled?: boolean;
  className?: string;
}) {
  const style =
    variant === "primary"
      ? "default"
      : variant === "secondary"
        ? "outline"
        : "ghost";
  if (href) {
    return (
      <a
        href={href}
        className={cn(
          buttonVariants({ variant: style, className }),
          disabled && "pointer-events-none opacity-50",
        )}
        aria-disabled={disabled || undefined}
      >
        {children}
      </a>
    );
  }

  return (
    <UiButton
      variant={style}
      type={type ?? "submit"}
      disabled={disabled}
      className={className}
    >
      {children}
    </UiButton>
  );
}

export function Surface({
  id,
  children,
  className = "",
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      data-slot="card"
      className={cn(cardClassName, "overflow-hidden", className)}
    >
      {children}
    </section>
  );
}

interface FieldDetails {
  label: string;
  hint?: string;
  error?: string;
  className?: string;
}

function LabeledControl({
  label,
  hint,
  error,
  className,
  id,
  describedBy,
  children,
}: FieldDetails & {
  id?: string;
  describedBy?: string;
  children: (attributes: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: true;
  }) => ReactNode;
}) {
  const fallbackId = useId();
  const controlId = id ?? fallbackId;
  const errorId = error ? `${controlId}-error` : undefined;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const descriptions = [errorId, hintId, describedBy].filter(Boolean).join(" ");

  return (
    <div className={cn("block min-w-0", className)}>
      <label
        htmlFor={controlId}
        className="mb-1.5 block text-sm font-semibold text-foreground"
      >
        {label}
      </label>
      {children({
        id: controlId,
        "aria-describedby": descriptions || undefined,
        ...(error ? { "aria-invalid": true } : {}),
      })}
      {error ? (
        <span
          id={errorId}
          role="alert"
          className="mt-1.5 block text-sm font-medium text-rose-700"
        >
          {error}
        </span>
      ) : null}
      {hint ? (
        <span
          id={hintId}
          className="mt-1.5 block text-xs leading-relaxed text-muted-foreground"
        >
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & FieldDetails) {
  return (
    <LabeledControl
      label={label}
      hint={hint}
      error={error}
      className={className}
      id={props.id}
      describedBy={props["aria-describedby"]}
    >
      {(attributes) => (
        <Input
          {...props}
          {...attributes}
          // Flex layout pushes the native picker offscreen at large text sizes.
          className={cn(
            props.type === "date" || props.type === "time"
              ? "block px-2"
              : undefined,
            "read-only:cursor-default read-only:bg-muted",
          )}
        />
      )}
    </LabeledControl>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & FieldDetails) {
  return (
    <LabeledControl
      label={label}
      hint={hint}
      error={error}
      className={className}
      id={props.id}
      describedBy={props["aria-describedby"]}
    >
      {(attributes) => (
        <div className="relative">
          <select
            {...props}
            {...attributes}
            className={cn(
              formControlClassName,
              "h-[max(44px,1.8em)] appearance-none pr-9 leading-normal forced-colors:appearance-auto",
            )}
          >
            {children}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground forced-colors:hidden"
          />
        </div>
      )}
    </LabeledControl>
  );
}

export function TextAreaField({
  label,
  hint,
  error,
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & FieldDetails) {
  return (
    <LabeledControl
      label={label}
      hint={hint}
      error={error}
      className={className}
      id={props.id}
      describedBy={props["aria-describedby"]}
    >
      {(attributes) => <Textarea {...props} {...attributes} />}
    </LabeledControl>
  );
}

const statusStyles: Record<string, string> = {
  published: "border-transparent bg-emerald-100 text-emerald-800",
  draft: "border-transparent bg-amber-100 text-amber-900",
  archived: "border-slate-200 bg-slate-100 text-slate-700",
  scheduled: "border-sky-200 bg-sky-50 text-sky-800",
  cancelled: "border-rose-200 bg-rose-50 text-rose-800",
  active: "border-emerald-200 bg-emerald-50 text-emerald-800",
  disabled: "border-slate-200 bg-slate-100 text-slate-700",
  owner: "border-violet-200 bg-violet-50 text-violet-800",
  editor: "border-slate-200 bg-slate-100 text-slate-700",
  org_owner: "border-violet-200 bg-violet-50 text-violet-800",
  org_editor: "border-slate-200 bg-slate-100 text-slate-700",
  access: "border-sky-200 bg-sky-50 text-sky-800",
};

/** A status or role pill. `label` replaces the status as its text, as written. */
export function StatusPill({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const normalized = status.toLowerCase();
  const Glyph =
    normalized === "published"
      ? CircleCheck
      : normalized === "draft"
        ? Pencil
        : normalized === "archived"
          ? Archive
          : undefined;
  return (
    <Badge
      variant="outline"
      data-status={normalized}
      className={cn(
        "max-w-full shrink-0 rounded-full px-2.5 text-center leading-tight",
        label ? undefined : "capitalize",
        statusStyles[normalized] ?? statusStyles.draft,
      )}
    >
      {Glyph ? (
        <Glyph aria-hidden="true" className="size-3.5 shrink-0" />
      ) : null}
      {label ?? normalized.replaceAll("_", " ")}
    </Badge>
  );
}

export function Banner({
  tone = "info",
  children,
}: {
  tone?: "info" | "success" | "error";
  children: ReactNode;
}) {
  const styles = {
    info: "border-sky-200 bg-sky-50 text-sky-950",
    success: "border-emerald-200 bg-emerald-50 text-emerald-950",
    error: "border-rose-200 bg-rose-50 text-rose-950",
  }[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`mb-5 rounded-lg border px-4 py-3 text-sm leading-relaxed ${styles}`}
    >
      {children}
    </div>
  );
}

export function StatCard({
  label,
  value,
  detail,
  accent = "sky",
  icon,
}: {
  label: string;
  value: number | string;
  detail: string;
  accent?: "sky" | "navy" | "green" | "amber";
  icon?: ReactNode;
}) {
  const tones = {
    sky: "bg-sky-50 text-sky-800",
    navy: "bg-indigo-50 text-indigo-800",
    green: "bg-emerald-50 text-emerald-800",
    amber: "bg-amber-50 text-amber-900",
  };
  return (
    <Card className="shadow-none">
      <CardContent className="min-h-[132px] p-3 sm:min-h-[124px] sm:p-4">
        <div className="flex flex-wrap-reverse items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted-foreground sm:text-sm">
            {label}
          </p>
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-lg sm:size-9 ${tones[accent]}`}
          >
            {icon ?? (
              <CalendarDays className="size-[18px]" aria-hidden="true" />
            )}
          </span>
        </div>
        <div className="mt-2">
          <p className="font-display text-2xl font-bold tabular-nums leading-none text-foreground">
            {value}
          </p>
          <p className="mt-1.5 text-xs leading-snug text-muted-foreground">
            {detail}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex min-h-52 flex-col items-center justify-center px-6 py-10 text-center">
      <span className="mb-4 grid size-11 place-items-center rounded-xl bg-sky-50 text-sky-800">
        <CalendarDays className="size-5" aria-hidden="true" />
      </span>
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatMoment(value: number) {
  return `${new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(value)} UTC`;
}
