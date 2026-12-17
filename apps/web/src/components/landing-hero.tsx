import type { Messages } from "@/i18n";
import { AppPreview, type AppPreviewScreen } from "./app-preview";
import styles from "./landing-hero.module.css";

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
  messages,
  action,
  platforms,
  screens,
  previewLabel,
  previewNote,
  pauseLabel,
  playLabel,
}: {
  messages: Messages;
  action: string;
  platforms: string;
  screens: readonly AppPreviewScreen[];
  previewLabel: string;
  previewNote: string;
  pauseLabel: string;
  playLabel: string;
}) {
  const { hero } = messages;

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
          className={`${styles.look} gap-2 text-sm underline-offset-4 hover:underline`}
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
      <div className={styles.preview}>
        <AppPreview
          id="inside"
          screens={screens}
          label={previewLabel}
          note={previewNote}
          pauseLabel={pauseLabel}
          playLabel={playLabel}
        />
      </div>
    </section>
  );
}
