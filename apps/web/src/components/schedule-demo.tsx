"use client";

import { useState } from "react";
import styles from "./landing-hero.module.css";

type Session = { time: string; title: string; room: string };

/** A page-local example. It never saves a preference or submits a form. */
export function ScheduleDemo({
  sample,
  day,
  plan,
  hint,
  sessions,
}: {
  sample: string;
  day: string;
  plan: string;
  hint: string;
  sessions: readonly Session[];
}) {
  const [starred, setStarred] = useState(() => sessions.map((_, i) => i < 2));

  return (
    <fieldset className={styles.demo}>
      <legend className="sr-only">{sample}</legend>
      <div className={styles.day}>
        <div>
          <span>{sample}</span>
          <strong>{day}</strong>
        </div>
        <svg
          aria-hidden="true"
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M7 3v4m10-4v4M3 10h18m-12 5 2 2 4-4" />
        </svg>
      </div>
      {sessions.map(({ time, title, room }, index) => (
        <label key={time} className={styles.session}>
          <span className={styles.time}>{time}</span>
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
        </label>
      ))}
      <div className={styles.summary}>
        <output aria-atomic="true">
          {plan} · {starred.filter(Boolean).length}/{sessions.length}
        </output>
        <span>{hint}</span>
      </div>
    </fieldset>
  );
}
