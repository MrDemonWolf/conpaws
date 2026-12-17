import { cache, WorkerEntrypoint } from "cloudflare:workers";
import { createApp } from "./app";
import type { Bindings } from "./bindings";

const app = createApp();

/**
 * Default entrypoint for api.conpaws.com. `purge` has to live here: Workers
 * cache purge only clears entries stored by the entrypoint that calls it, and
 * these routes are served by this class's `fetch`. A named entrypoint would
 * purge a different cache and leave /v1 on the old revision.
 */
export default class CatalogApi extends WorkerEntrypoint<Bindings> {
  async fetch(request: Request) {
    return app.fetch(request, this.env, this.ctx);
  }

  async purge(tags: readonly string[]) {
    return cache.purge({ tags: [...tags] });
  }
}
