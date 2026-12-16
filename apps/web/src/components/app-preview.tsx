"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Image from "next/image";
import { useState } from "react";
import styles from "./app-preview.module.css";

export interface AppPreviewScreen {
  id: "browse" | "plan" | "reminders";
  title: string;
  description: string;
}

interface AppPreviewProps {
  screens: readonly AppPreviewScreen[];
  label: string;
  note: string;
}

function ScreenCapture({ screen }: { screen: AppPreviewScreen }) {
  return (
    <div className={styles.screen}>
      {(["light", "dark"] as const).map((theme) => (
        <Image
          key={theme}
          className={styles.image}
          data-capture-theme={theme}
          src={`/app-preview/${screen.id}${theme === "dark" ? "-dark" : ""}.png`}
          alt=""
          width={440}
          height={956}
          sizes="280px"
        />
      ))}
    </div>
  );
}

export function AppPreview({ screens, label, note }: AppPreviewProps) {
  const [active, setActive] = useState(0);
  const reduce = useReducedMotion();
  const screen = screens[active] ?? screens[0];
  if (!screen) return null;

  const show = (index: number) => {
    const next = screens[index];
    if (!next) return;
    setActive(index);
    document.getElementById(`preview-tab-${next.id}`)?.focus();
  };

  return (
    <section className={styles.stage} aria-label={label}>
      <div className={styles.tabs} role="tablist" aria-label={label}>
        {screens.map((item, index) => (
          <button
            key={item.id}
            id={`preview-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-controls="preview-panel"
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => {
              const next =
                event.key === "ArrowRight" || event.key === "ArrowDown";
              const previous =
                event.key === "ArrowLeft" || event.key === "ArrowUp";
              if (!next && !previous) return;
              event.preventDefault();
              const delta = next ? 1 : -1;
              show((index + delta + screens.length) % screens.length);
            }}
          >
            {index === active ? (
              <motion.span
                aria-hidden="true"
                className={styles.tabThumb}
                layoutId={reduce ? undefined : "preview-tab"}
                transition={{
                  duration: reduce ? 0 : 0.32,
                  ease: [0.16, 1, 0.3, 1],
                }}
              />
            ) : null}
            <span className={styles.tabLabel}>{item.title}</span>
          </button>
        ))}
      </div>
      <div className={styles.layout}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.figure
            key={screen.id}
            id="preview-panel"
            role="tabpanel"
            aria-labelledby={`preview-tab-${screen.id}`}
            className={styles.figure}
            initial={reduce ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 1 } : { opacity: 0, y: -8 }}
            transition={{
              duration: reduce ? 0 : 0.28,
              ease: [0.22, 0.9, 0.3, 1],
            }}
          >
            <ScreenCapture screen={screen} />
          </motion.figure>
        </AnimatePresence>
        <div className={styles.copy}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={screen.id}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 1 } : { opacity: 0, y: -6 }}
              transition={{
                duration: reduce ? 0 : 0.28,
                ease: [0.16, 1, 0.3, 1],
              }}
            >
              <h3>{screen.title}</h3>
              <p>{screen.description}</p>
            </motion.div>
          </AnimatePresence>
          <p className={styles.note}>{note}</p>
        </div>
      </div>
    </section>
  );
}
