"use client";

import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import type { Messages } from "@/i18n";
import styles from "./site-header.module.css";

const choices = ["system", "light", "dark"] as const;

function ThemeIcon({ choice }: { choice: (typeof choices)[number] }) {
  if (choice === "dark") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
        <path
          d="M21 14.5A8.5 8.5 0 0 1 9.5 3 7 7 0 1 0 21 14.5Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    );
  }
  if (choice === "light") {
    return (
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" />
    </svg>
  );
}

export function AppearancePicker({
  labels,
  presentation = "inline",
}: {
  labels: Messages["appearance"];
  presentation?: "inline" | "button";
}) {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef<HTMLDetailsElement>(null);
  // The server cannot read the saved preference; keep hydration consistent.
  useEffect(() => setMounted(true), []);
  const choice =
    mounted && (theme === "light" || theme === "dark") ? theme : "system";
  const compact = presentation === "button";
  const title = `${labels.label}: ${labels[choice]}`;

  if (compact) {
    return (
      <details ref={menuRef} data-theme-menu className={styles.themeDetails}>
        <summary className={styles.preference} aria-label={title} title={title}>
          <ThemeIcon choice={choice} />
          <span className="sr-only">{labels.label}</span>
        </summary>
        <div
          className={styles.themeMenu}
          role="listbox"
          aria-label={labels.label}
        >
          {choices.map((value) => (
            <button
              key={value}
              type="button"
              role="option"
              aria-selected={choice === value}
              onClick={() => {
                setTheme(value);
                if (menuRef.current) menuRef.current.open = false;
              }}
            >
              {labels[value]}
            </button>
          ))}
        </div>
      </details>
    );
  }

  return (
    <label className="grid min-w-0 gap-2 text-base text-foreground">
      <span className="[overflow-wrap:anywhere]">{labels.label}</span>
      <select
        className="h-[max(2.75rem,1.8em)] w-full min-w-0 max-w-full rounded-lg border border-border bg-background px-3 text-base text-foreground disabled:opacity-60"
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
