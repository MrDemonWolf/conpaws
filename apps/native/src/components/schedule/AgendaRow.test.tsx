import { createInstance } from "i18next";
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider } from "react-i18next";
import type { GestureResponderEvent, PressableProps } from "react-native";
import { describe, expect, it, vi } from "vitest";
import de from "@/locales/de.json";
import { AgendaRow } from "./AgendaRow";
import { ScheduleDays } from "./ScheduleDays";
import { TimelineGap } from "./ScheduleTimeline";

const { pressable, dimensions } = vi.hoisted(() => ({
  pressable: vi.fn((_props: PressableProps) => {}),
  dimensions: { fontScale: 1 },
}));
vi.mock("react-native", () => ({
  useWindowDimensions: () => dimensions,
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Pressable: (props: PressableProps) => {
    pressable(props);
    return props.children;
  },
}));
vi.mock("lucide-react-native", () => ({
  ArrowRight: () => null,
  ChevronRight: "i",
  Coffee: () => null,
  TriangleAlert: () => null,
  Clock: "i",
  MapPin: "i",
  Star: "i",
}));
vi.mock("@/components/ui", async () => ({
  Row: (await import("@/components/ui/Row")).Row,
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  Badge: ({ label }: { label: string }) => <b>{label}</b>,
  PRESS_DIM: "",
}));
vi.mock("@/hooks/useResolvedColorScheme", () => ({
  useResolvedColorScheme: () => "dark",
}));

it("labels shortcuts with full dates and overnight finishes and links only reachable days", async () => {
  const i18n = createInstance();
  await i18n.init({ lng: "de", resources: { de: { translation: de } } });
  const last = {
    id: "dance",
    conventionId: "preview",
    conventionName: "Preview",
    timeZone: "Europe/Berlin",
    startTime: "2026-09-04T21:30:00Z",
    endTime: "2026-09-04T22:30:00Z",
    event: { title: "Private event", feedStatus: null },
  };
  const onJump = vi.fn();
  pressable.mockClear();
  const markup = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <ScheduleDays
        days={[
          { key: "2026-09-03", count: 1, targetId: undefined, last: undefined },
          { key: "2026-09-04", count: 2, targetId: "first", last },
        ]}
        locale="de-DE"
        hour12={false}
        onJump={onJump}
      />
    </I18nextProvider>,
  );
  expect(markup).toContain("1 gespeichert");
  expect(markup).not.toContain("Private event");
  expect(pressable).toHaveBeenCalledOnce();
  const button = pressable.mock.calls[0][0];
  expect(button.accessibilityRole).toBe("button");
  expect(button.testID).toBe("schedule-day-2026-09-04");
  expect(button.accessibilityLabel).toMatch(
    /Freitag, 4\. September, 2 gespeichert, Bis Sa\.? 00:30/,
  );
  button.onPress?.({} as GestureResponderEvent);
  expect(onJump).toHaveBeenCalledWith("first");
});

function renderRow(
  props: Partial<ComponentProps<typeof AgendaRow>>,
  fontScale = 1,
) {
  dimensions.fontScale = fontScale;
  pressable.mockClear();
  const markup = renderToStaticMarkup(
    <AgendaRow
      title="Meetup"
      startClock="6:30"
      dayPeriod="PM"
      untilLabel="Until 7:30 PM"
      room="Hall A"
      status="now"
      statusLabel="Now"
      {...props}
    />,
  );
  expect(pressable).toHaveBeenCalledOnce();
  return { markup, button: pressable.mock.calls[0][0] };
}

it("announces the featured range once and keeps the event action and warnings", () => {
  const open = vi.fn();
  const { markup, button } = renderRow({
    timeline: {
      first: true,
      last: false,
      featured: { label: "Happening now", timeRange: "6:30–7:30 PM" },
    },
    contextLabel: "Preview Con",
    onPress: open,
    accessibilityHint: "Open convention",
    ageBadge: { variant: "age-adult", label: "18+" },
    reminderLabel: "10 min before",
    hasConflict: true,
    conflictLabel: "Overlap",
    contentWarningLabel: "Content warning",
  });
  expect(button.accessibilityRole).toBe("button");
  expect(button.onPress).toBe(open);
  expect(button.accessibilityHint).toBe("Open convention");
  expect(button.accessibilityLabel).toBe(
    "Happening now, Meetup, 6:30–7:30 PM, 18+, Hall A, Preview Con, 10 min before, Overlap, Content warning",
  );
  expect(markup).not.toContain("Until");
  expect(markup).not.toContain(">Now<");
  for (const label of [
    "6:30–7:30 PM",
    "Hall A",
    "Preview Con",
    "18+",
    "10 min before",
    "Overlap",
    "Content warning",
  ]) {
    expect(markup).toContain(label);
  }
});

it("gives a standalone next event its own day without repeating its time", () => {
  const { markup, button } = renderRow({
    timeline: {
      first: true,
      last: true,
      featured: {
        label: "Up next",
        day: "Sunday, May 17",
        timeRange: "6:30–7:30 PM",
      },
    },
    status: "upcoming",
  });
  expect(button.accessibilityLabel).toBe(
    "Up next, Sunday, May 17, Meetup, 6:30–7:30 PM, Hall A",
  );
  expect(markup).toContain("Sunday, May 17");
  expect(markup).not.toContain("Until");
});

describe.each([
  { name: "Schedule", timeline: { first: true, last: true } },
  { name: "My Plan", timeline: undefined },
])("$name", ({ timeline }) => {
  it.each([
    { feedStatusLabel: "Removed", fontScale: 1 },
    { feedStatusLabel: "Cancelled", fontScale: 2 },
  ])(
    "keeps time and venue without calling a $feedStatusLabel row live",
    ({ fontScale, feedStatusLabel }) => {
      const { markup, button } = renderRow(
        { timeline, feedStatusLabel },
        fontScale,
      );
      expect(button.accessibilityLabel).toBe(
        `${feedStatusLabel}, Meetup, 6:30 PM, Until 7:30 PM, Hall A`,
      );
      expect(markup).toContain(feedStatusLabel);
      expect(markup).not.toContain(">Now<");
      expect(markup).toContain("6:30");
      expect(markup).toContain("Hall A · Until 7:30 PM");
    },
  );

  it.each([
    { dayPeriod: "午後", startLabel: "午後6:30", fontScale: 1 },
    { dayPeriod: "오후", startLabel: "오후 6:30", fontScale: 2 },
  ])(
    "displays and announces $startLabel in local order",
    ({ fontScale, dayPeriod, startLabel }) => {
      const { markup, button } = renderRow(
        { timeline, dayPeriod, startLabel, untilLabel: undefined },
        fontScale,
      );
      expect(markup).toContain(`>${dayPeriod}</span><span>6:30<`);
      expect(button.accessibilityLabel).toBe(
        `Meetup, ${startLabel}, Hall A, Now`,
      );
    },
  );
});

it("keeps the My Plan long press and active badge outside the timeline", () => {
  const onLongPress = vi.fn();
  const { markup, button } = renderRow({ onLongPress });
  expect(button.onLongPress).toBe(onLongPress);
  expect(button.accessibilityLabel).toBe(
    "Meetup, 6:30 PM, Until 7:30 PM, Hall A, Now",
  );
  expect(markup).toContain(">Now<");
  expect(markup).toContain(">6:30</span><span>PM<");
});

describe("schedule breaks", () => {
  it.each([
    { gap: { kind: "free", minutes: 90 }, label: "1 h 30 min free" },
    { gap: { kind: "backToBack" }, label: "Back-to-back" },
    { gap: { kind: "overlap", minutes: 20 }, label: "20 min overlap" },
  ] as const)("shows $label once without an event action", ({ gap, label }) => {
    dimensions.fontScale = 2;
    pressable.mockClear();
    const row = renderToStaticMarkup(<TimelineGap gap={gap} label={label} />);
    expect(row.split(label)).toHaveLength(2);
    expect(pressable).not.toHaveBeenCalled();
  });
});
