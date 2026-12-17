import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getMessages } from "@/i18n";
import { AppPreview } from "./app-preview";
import { LandingHero } from "./landing-hero";

vi.mock("next/image", () => ({
  default: ({
    fill,
    alt,
    src,
    className,
    ...props
  }: {
    fill?: boolean;
    alt: string;
    src: string;
    className?: string;
    "data-capture-theme"?: string;
  }) =>
    createElement("img", {
      alt,
      src,
      className,
      "data-capture-theme": props["data-capture-theme"],
      "data-fill": fill ? "true" : undefined,
    }),
}));

const screens = [
  {
    id: "browse" as const,
    title: "Browse",
    description: "Browse the full convention schedule.",
  },
  {
    id: "plan" as const,
    title: "My plan",
    description: "Keep the panels you chose together in My plan.",
  },
  {
    id: "reminders" as const,
    title: "Reminders",
    description: "Choose a default reminder or set one per event.",
  },
];

describe("app preview", () => {
  it("renders one phone, the pills, and both theme captures", () => {
    const html = renderToStaticMarkup(
      <AppPreview
        id="inside"
        label="App preview screens"
        note="In-development app preview. Fictional data."
        pauseLabel="Pause preview"
        playLabel="Play preview"
        screens={screens}
      />,
    );
    expect(html).toContain('id="inside"');
    expect(html).toContain('data-phone-clip=""');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain(">Browse</span>");
    expect(html).toContain(">My plan</span>");
    expect(html).toContain(">Reminders</span>");
    expect(html).toContain('src="/app-preview/browse.png"');
    expect(html).toContain('src="/app-preview/browse-dark.png"');
    expect(html).toContain('src="/app-preview/plan.png"');
    expect(html).toContain('src="/app-preview/reminders-dark.png"');
    expect(html).toContain("In-development app preview. Fictional data.");
    expect(html.match(/data-phone-clip/g)).toHaveLength(1);
  });

  it("puts that phone in the hero instead of the sample schedule", () => {
    const messages = getMessages("en");
    const html = renderToStaticMarkup(
      <LandingHero
        messages={messages}
        action={messages.nav.joinWaitlist}
        platforms={messages.hero.platforms}
        screens={screens}
        previewLabel={messages.showcase.label}
        previewNote={messages.showcase.note}
        pauseLabel={messages.showcase.pausePreview}
        playLabel={messages.showcase.playPreview}
      />,
    );
    expect(html).toContain("Your con weekend,");
    expect(html).toContain('href="#waitlist"');
    expect(html).toContain('href="#inside"');
    expect(html).toContain('id="inside"');
    expect(html).toContain("data-phone-clip");
    expect(html).not.toContain("Sample schedule");
    expect(html).not.toContain("<fieldset");
  });
});
