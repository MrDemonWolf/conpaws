import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import {
  conventionEventsQueryOptions,
  conventionQueryOptions,
} from "./convention-queries";

vi.mock("@/db/repositories/conventions", () => ({
  getById: async (id: string) => ({ id }),
}));
vi.mock("@/db/repositories/events", () => ({
  getByConventionId: async (conventionId: string) => [{ conventionId }],
}));

it.each([
  [undefined, false],
  ["", false],
  ["sample", true],
] as const)(
  "enables both SQLite reads only for a convention id (%s)",
  (id, enabled) => {
    expect(conventionQueryOptions(id).enabled).toBe(enabled);
    expect(conventionEventsQueryOptions(id).enabled).toBe(enabled);
  },
);

it("uses the existing per-convention keys and invalidates only the changed schedule", async () => {
  const client = new QueryClient();
  await client.fetchQuery(conventionQueryOptions("a"));
  await client.fetchQuery(conventionEventsQueryOptions("a"));
  await client.fetchQuery(conventionEventsQueryOptions("b"));

  expect(client.getQueryData(["convention", "a"])).toEqual({ id: "a" });
  expect(client.getQueryData(["events", "a"])).toEqual([{ conventionId: "a" }]);
  await client.invalidateQueries({ queryKey: ["events", "a"] });
  expect(client.getQueryState(["events", "a"])?.isInvalidated).toBe(true);
  expect(client.getQueryState(["events", "b"])?.isInvalidated).toBe(false);
  expect(client.getQueryState(["convention", "a"])?.isInvalidated).toBe(false);
  client.clear();
});
