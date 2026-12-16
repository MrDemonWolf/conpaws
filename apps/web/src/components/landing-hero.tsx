import type { Messages } from "@/i18n";
import type { Locale } from "@/i18n/config";
import styles from "./landing-hero.module.css";
import { ScheduleDemo } from "./schedule-demo";

function keepTogether(text: string) {
  const parts = text.split(/(Wi-Fi)/g);
  return parts.map((part) =>
    part === "Wi-Fi" ? (
      <span key={part} className={styles.unbreak}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

export function LandingHero({
  locale,
  messages,
  action,
  platforms,
}: {
  locale: Locale;
  messages: Messages;
  action: string;
  platforms: string;
}) {
  const { hero, mock, showcase } = messages;
  // Format once on the server. The sample is a wall clock, independent of
  // both the build host's time zone and the visitor's.
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  });
  const session = (hour: number, title: string, room: string) => ({
    time: time.format(Date.UTC(2026, 6, 4, hour)),
    title,
    room,
  });

  return (
    <section className={styles.hero} aria-labelledby="hero-title">
      <div className={styles.intro}>
        <h1 id="hero-title">
          {keepTogether(hero.title)}{" "}
          <span className={styles.titleAccent}>
            {keepTogether(hero.titleAccent)}
          </span>
        </h1>
        <p>{hero.body}</p>
      </div>
      <div className={styles.actions}>
        <a href="#waitlist" className="waitlist-motion rounded-xl font-bold">
          {action}
        </a>
        <p>{platforms}</p>
        <a
          href="#inside"
          className="gap-2 text-sm underline-offset-4 hover:underline"
        >
          {hero.secondary}
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          >
            <path d="M8 2v11m-5-5 5 5 5-5" />
          </svg>
        </a>
      </div>
      <ScheduleDemo
        sample={hero.sample}
        day={mock.daySaturdayFull}
        hint={hero.hint}
        now={hero.now}
        browse={showcase.browseTitle}
        plan={showcase.planTitle}
        sessions={[
          session(10, mock.events.fursuitParade, mock.rooms.mainHall),
          session(14, mock.events.drawingForBeginners, mock.rooms.hallB),
          session(20, mock.events.djNight, mock.rooms.ballroom),
        ]}
      />
    </section>
  );
}
