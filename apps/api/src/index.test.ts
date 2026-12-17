import { beforeEach, describe, expect, it, vi } from "vitest";

const { purge } = vi.hoisted(() => ({
  purge: vi.fn(async () => ({ success: true, errors: [] })),
}));

vi.mock("cloudflare:workers", () => ({
  cache: { purge },
  WorkerEntrypoint: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));

import CatalogApi from "./index";

describe("default entrypoint cache purge", () => {
  beforeEach(() => {
    purge.mockClear();
  });

  it("purges the tags from the entrypoint that serves /v1", async () => {
    const worker = new CatalogApi({} as ExecutionContext, {});
    const tags = ["catalog-index", "demo-id", "demo-con"];
    await expect(worker.purge(tags)).resolves.toEqual({
      success: true,
      errors: [],
    });
    expect(purge).toHaveBeenCalledWith({ tags });

    const response = await worker.fetch(
      new Request("https://api.conpaws.com/v1/conventions"),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-tag")).toBeNull();
  });
});
