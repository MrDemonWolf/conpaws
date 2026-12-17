import { describe, expect, it } from "vitest";
import nextConfig from "./next.config";

describe("Next image optimizer policy", () => {
  it("keeps the image optimizer disabled on the Worker", () => {
    expect(nextConfig.images?.unoptimized).toBe(true);
  });
});
