import Image from "next/image";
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
  variant?: "hero" | "gallery";
}

function ScreenCapture({
  screen,
  hero = false,
}: {
  screen: AppPreviewScreen;
  hero?: boolean;
}) {
  return (
    <div className={styles.screen}>
      {(["light", "dark"] as const).map((theme) => (
        <Image
          key={theme}
          className={styles.image}
          data-capture-theme={theme}
          src={`/app-preview/${screen.id}${theme === "dark" ? "-dark" : ""}.png`}
          alt={hero ? screen.description : ""}
          width={440}
          height={956}
          sizes={hero ? "208px" : "240px"}
          loading={hero ? "eager" : "lazy"}
          fetchPriority={hero && theme === "light" ? "high" : undefined}
        />
      ))}
    </div>
  );
}

export function AppPreview({
  screens,
  label,
  note,
  variant = "hero",
}: AppPreviewProps) {
  const selected = screens[0];
  if (!selected) return null;

  if (variant === "gallery") {
    return (
      <>
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to focus this named scroll region to pan the screenshot rail. */}
        <section className={styles.gallery} aria-label={label} tabIndex={0}>
          {screens.map((screen) => (
            <figure className={styles.figure} key={screen.id}>
              <ScreenCapture screen={screen} />
              <figcaption className={styles.caption}>
                <strong>{screen.title}</strong>
                <p>{screen.description}</p>
              </figcaption>
            </figure>
          ))}
        </section>
        <p className="mt-3 text-center text-sm text-muted-foreground">{note}</p>
      </>
    );
  }

  return (
    <figure className={styles.hero}>
      <ScreenCapture screen={selected} hero />
      <figcaption className="sr-only">
        {selected.title}. {note}
      </figcaption>
    </figure>
  );
}
