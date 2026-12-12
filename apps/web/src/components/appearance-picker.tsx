"use client";

import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import type { Messages } from "@/i18n";
import styles from "./site-header.module.css";

const choices = ["system", "light", "dark"] as const;

export function AppearancePicker({
  labels,
  presentation = "inline",
}: {
  labels: Messages["appearance"];
  presentation?: "inline" | "button";
}) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  // The server cannot read the saved preference; keep hydration consistent.
  useEffect(() => setMounted(true), []);
  const choice =
    mounted && (theme === "light" || theme === "dark") ? theme : "system";
  const compact = presentation === "button";

  return (
    <label
      className={
        compact
          ? styles.preference
          : "grid min-w-0 gap-2 text-base text-foreground"
      }
      title={compact ? `${labels.label}: ${labels[choice]}` : undefined}
    >
      {compact ? (
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
          {choice === "dark" ? (
            <path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z" />
          ) : choice === "light" ? (
            <>
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
            </>
          ) : (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" />
            </>
          )}
        </svg>
      ) : null}
      <span className={compact ? "sr-only" : "[overflow-wrap:anywhere]"}>
        {labels.label}
      </span>
      <select
        className={
          compact
            ? styles.themeSelect
            : "h-[max(2.75rem,1.8em)] w-full min-w-0 max-w-full rounded-lg border border-border bg-background px-3 text-base text-foreground disabled:opacity-60"
        }
        value={choice}
        disabled={!mounted}
        onChange={(event) => setTheme(event.target.value)}
      >
        {choices.map((value) => (
          <option key={value} value={value}>
            {labels[value]}
          </option>
        ))}
      </select>
    </label>
  );
}
