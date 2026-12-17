import { createInstance } from "i18next";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PressableProps } from "react-native";
import { expect, it, vi } from "vitest";
import type { ConventionEvent } from "@/db/schema";
import de from "@/locales/de.json";
import en from "@/locales/en.json";
import { ConventionEventRow } from "./ConventionEventRow";

const { dimensions, pressable } = vi.hoisted(() => ({
  dimensions: { width: 834, height: 1210, fontScale: 1 },
  pressable: vi.fn((_props: PressableProps) => {}),
}));
vi.mock("react-native", () => ({
  useWindowDimensions: () => dimensions,
  View: ({ children }: { children: ReactNode }) => children,
  Pressable: (props: PressableProps) => {
    pressable(props);
    return props.children;
  },
}));
vi.mock("lucide-react-native", () => ({
  AlertTriangle: () => "Warning",
  Clock: () => null,
  Star: () => null,
}));
vi.mock("@/components/ui", () => ({
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  Badge: ({ label }: { label: string }) => <b>{label}</b>,
  PRESS_DIM: "",
}));
vi.mock("@/hooks/useResolvedColorScheme", () => ({
  useResolvedColorScheme: () => "dark",
}));
vi.mock("@/services/haptics", () => ({
  hapticTap: vi.fn(),
  hapticLongPress: vi.fn(),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: i18n.t }) }));

const i18n = createInstance();
await i18n.init({
  lng: "en",
  resources: { en: { translation: en }, de: { translation: de } },
});
const panel: ConventionEvent = {
  id: "night",
  conventionId: "preview",
  title: "Midnight meetup",
  startTime: "2026-09-05T04:30:00Z",
  endTime: "2026-09-05T06:00:00Z",
  room: "Hall A",
  location: "Main building",
  category: "Social",
  ageRating: "adult",
  isAgeRestricted: true,
  contentWarning: true,
  isInSchedule: true,
  description: "Meet the artists.",
  reminderMinutes: null,
  feedStatus: null,
  type: null,
  sourceUid: null,
  sourceUrl: null,
  createdAt: "",
  updatedAt: "",
};

function renderRow(
  changes: Partial<ConventionEvent> = {},
  { width = 834, height = 1210, fontScale = 1, locale = "en" } = {},
) {
  Object.assign(dimensions, { width, height, fontScale });
  pressable.mockClear();
  const markup = renderToStaticMarkup(
    <ConventionEventRow
      event={{ ...panel, ...changes }}
      timeZone="America/Chicago"
      locale={locale}
      hour12={false}
      showProvenance={false}
      hasConflict={false}
      onStarPress={vi.fn()}
      onSelect={vi.fn()}
    />,
  );
  const label = pressable.mock.calls[0][0].accessibilityLabel;
  return { text: markup.replace(/<[^>]+>/g, " "), label };
}

it("names the star after the panel and whether it is already saved", () => {
  renderRow();
  const star = pressable.mock.calls
    .map(([props]) => props)
    .find((props) => props.testID === "convention-event-star-night");
  expect(star?.accessibilityLabel).toBe("Remove Midnight meetup from my plan");
  expect(star?.accessibilityState).toEqual({ selected: true });
});

it("shows duration and room on wide rows while retaining overnight, age and warning details", () => {
  const { text, label } = renderRow();
  expect(text).toMatch(/23:30.+Sat 01:00.+1 h 30 min.+Midnight meetup/);
  expect(text).toMatch(/Hall A.+Social/);
  expect(text).toContain("Warning");
  expect(label).toMatch(/^Midnight meetup, 23:30 to Sat 01:00, 18\+ Adult/);
  for (const part of [
    "1 h 30 min",
    "Hall A",
    "Social",
    "Content warning",
    "Meet the artists.",
  ]) {
    expect(label?.split(part)).toHaveLength(2);
  }
});

it("keeps a repeated room and category to one mention on screen and in speech", () => {
  const { text, label } = renderRow({ category: panel.room });
  expect(text.split("Hall A")).toHaveLength(2);
  expect(label?.split("Hall A")).toHaveLength(2);
});

it("counts elapsed minutes when clocks jump forward during a panel", () => {
  const { text, label } = renderRow({
    startTime: "2026-03-08T07:45:00Z",
    endTime: "2026-03-08T08:15:00Z",
  });
  expect(text).toMatch(/01:45.+03:15.+30 minutes/);
  expect(label).toContain("30 minutes");
});

it.each([
  { width: 393, height: 852, fontScale: 1 },
  { width: 852, height: 393, fontScale: 1 },
  { width: 599, height: 1024, fontScale: 1 },
  { width: 834, height: 1210, fontScale: 1.6 },
])(
  "keeps the compact or stacked layout at $width × $height, scale $fontScale",
  (size) => {
    const { text, label } = renderRow({}, size);
    expect(text).toContain("Social · Hall A");
    expect(text).not.toContain("1 h 30 min");
    expect(label).not.toContain("1 h 30 min");
  },
);

it.each([
  { endTime: null },
  { endTime: panel.startTime },
  { endTime: "2026-09-05T08:30:00Z" },
  { feedStatus: "cancelled" },
  { feedStatus: "removed" },
] as const)(
  "omits duration for uncertain, drop-in or withdrawn sessions %o",
  (changes) => {
    const { text, label } = renderRow(changes);
    expect(text).not.toMatch(/\d+ (h\b|min)/);
    expect(label).not.toMatch(/\d+ (h\b|min)/);
    if (changes.feedStatus) {
      expect(
        label?.startsWith(en.convention.feedStatus[changes.feedStatus]),
      ).toBe(true);
    }
  },
);

it("uses translated duration and the fallback venue on a small tablet", async () => {
  await i18n.changeLanguage("de");
  try {
    const { text, label } = renderRow(
      { room: null },
      { width: 600, height: 600, fontScale: 1.4, locale: "de" },
    );
    expect(text).toContain("1 Std. 30 Min.");
    expect(label).toContain("1 Std. 30 Min.");
    expect(text).toMatch(/Main building.+Social/);
  } finally {
    await i18n.changeLanguage("en");
  }
});
