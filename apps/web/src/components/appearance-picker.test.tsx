import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getMessages } from "@/i18n";
import { AppearancePicker } from "./appearance-picker";

vi.mock("next-themes", () => ({
  useTheme: () => ({ theme: "dark", setTheme: vi.fn() }),
}));

describe("appearance picker", () => {
  it("keeps server markup stable until the saved preference can hydrate", () => {
    const html = renderToStaticMarkup(
      <AppearancePicker labels={getMessages("en").appearance} />,
    );
    expect(html).toContain("<label");
    expect(html).toContain("Appearance");
    expect(html).toContain('disabled=""');
    expect(html).toContain(
      '<option value="system" selected="">System</option>',
    );
    expect(html).toContain('<option value="light">Light</option>');
    expect(html).toContain('<option value="dark">Dark</option>');
  });

  it("offers every theme through the compact header control", () => {
    const html = renderToStaticMarkup(
      <AppearancePicker
        labels={getMessages("en").appearance}
        presentation="button"
      />,
    );
    expect(html).toContain('title="Appearance: System"');
    expect(html).toContain('<span class="sr-only">Appearance</span>');
    expect(html).toContain("<select");
    expect(html).toContain('disabled=""');
    expect(html).toContain(
      '<option value="system" selected="">System</option>',
    );
    expect(html).toContain('<option value="light">Light</option>');
    expect(html).toContain('<option value="dark">Dark</option>');
  });
});
