import { renderToStaticMarkup } from "react-dom/server";
import type { PressableProps } from "react-native";
import { describe, expect, it, vi } from "vitest";
import { CompareCard, type CompareCardProps } from "./CompareCard";

const pressable = vi.hoisted(() => vi.fn((_props: PressableProps) => null));
vi.mock("react-native", () => ({ View: "div", Pressable: pressable }));
vi.mock("lucide-react-native", () => ({ Check: "i", Clock: "i", MapPin: "i" }));
vi.mock("@/components/ui", () => ({ Badge: "b", Text: "span", PRESS_DIM: "" }));
vi.mock("@/hooks/useResolvedColorScheme", () => ({
  useResolvedColorScheme: () => "light",
}));

function renderCard(overrides: Partial<CompareCardProps> = {}) {
  pressable.mockClear();
  renderToStaticMarkup(
    <CompareCard
      title="Sketch jam"
      timeRange="3–4 PM"
      selected={false}
      inPlan={false}
      inPlanLabel="In your plan"
      onSelect={vi.fn()}
      {...overrides}
    />,
  );
  expect(pressable).toHaveBeenCalledOnce();
  return pressable.mock.calls[0][0];
}

describe("compare card accessibility", () => {
  it("announces the conflict and saved state once before the description", () => {
    const card = renderCard({
      category: "Art",
      room: "Studio B",
      overlapNote: "15 min overlaps your current choice",
      inPlan: true,
      summary: "Bring pencils.",
    });
    expect(card.accessibilityRole).toBe("radio");
    expect(card.accessibilityState?.checked).toBe(false);
    expect(card.accessibilityLabel).toBe(
      "Sketch jam, 3–4 PM, Studio B, Art, In your plan, 15 min overlaps your current choice, Bring pencils.",
    );
  });

  it("omits absent details and a description that repeats the title", () => {
    const card = renderCard({ selected: true, summary: "Sketch jam" });
    expect(card.accessibilityState?.checked).toBe(true);
    expect(card.accessibilityLabel).toBe("Sketch jam, 3–4 PM");
  });

  it("bounds a long imported description without splitting a Unicode character", () => {
    const card = renderCard({ summary: `${"a".repeat(99)}🐾more` });
    expect(card.accessibilityLabel).toMatch(/🐾…$/u);
  });

  it("keeps whole words at a nearby break in a long summary", () => {
    const first = "Bring a sketchbook. ".repeat(4);
    const card = renderCard({
      summary: `${first}Meet near the registration table.`,
    });
    expect(card.accessibilityLabel).toContain("Meet near the…");
  });
});
