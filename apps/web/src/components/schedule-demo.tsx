"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import styles from "./landing-hero.module.css";

const fade = [0.16, 1, 0.3, 1] as const;

type Session = { time: string; title: string; room: string };
type View = "browse" | "plan" | "now";

/** A page-local example. It never saves a preference or submits a form. */
export function ScheduleDemo({
  sample,
  day,
  browse,
  plan,
  hint,
  now,
  sessions,
}: {
  sample: string;
  day: string;
  browse: string;
  plan: string;
  hint: string;
  now: string;
  sessions: readonly Session[];
}) {
  const [starred, setStarred] = useState(() => sessions.map((_, i) => i < 2));
  const [view, setView] = useState<View>("browse");
  const reduce = useReducedMotion();
  const views = [
    ["browse", browse],
    ["plan", plan],
    ["now", now],
  ] as const;

  return (
    <fieldset className={styles.demo}>
      <legend className="sr-only">{sample}</legend>
      <div className={styles.switcher} data-view={view}>
        {views.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={view === id}
            onClick={() => setView(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className={styles.day}>
        <strong>{day}</strong>
      </div>
      <AnimatePresence initial={false} mode="popLayout">
        {sessions.map(({ time, title, room }, index) => {
          const shown =
            view === "browse" ||
            (view === "plan" && starred[index]) ||
            (view === "now" && index === 0);
          if (!shown) return null;
          return (
            <motion.label
              key={time}
              className={
                index === 0 ? `${styles.session} ${styles.now}` : styles.session
              }
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? { opacity: 1 } : { opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.32, ease: fade }}
            >
              <span className={styles.time}>
                {index === 0 ? (
                  <span className={styles.nowLabel}>{now}</span>
                ) : null}
                {time}
              </span>
              <span>
                <strong>{title}</strong>
                <span className={styles.room}>{room}</span>
              </span>
              <input
                type="checkbox"
                className="sr-only"
                checked={starred[index]}
                onChange={() =>
                  setStarred((values) =>
                    values.map((value, i) => (i === index ? !value : value)),
                  )
                }
              />
              <svg
                aria-hidden="true"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinejoin="round"
              >
                <path d="m12 2 3.1 6.35 7.05 1-5.1 5 1.2 7L12 18l-6.25 3.35 1.2-7-5.1-5 7.05-1Z" />
              </svg>
            </motion.label>
          );
        })}
      </AnimatePresence>
      <div className={styles.summary}>
        <output aria-atomic="true">
          {plan} ·{" "}
          <span key={starred.filter(Boolean).length} className={styles.count}>
            {starred.filter(Boolean).length}
          </span>
          /{sessions.length}
        </output>
        <span>{hint}</span>
      </div>
    </fieldset>
  );
}
