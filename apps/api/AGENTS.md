# AGENTS.md

Public catalog API Worker. Root [AGENTS.md](../../AGENTS.md) also applies. Paths in the preserved guidance below are relative to the repository root unless stated otherwise.

Read [admin guidance](../admin/AGENTS.md) for catalog ownership/publication and [infrastructure guidance](../../packages/infra/AGENTS.md) for bindings. Do not turn planned premium/cloud behavior into an implemented claim.

## API boundary

- **Backend (`apps/api`):** the public API is its own Cloudflare Worker, `conpaws-api`, on **api.conpaws.com** (Hono; routes under `/v1`, no `/api` prefix). It serves the read-only published catalog (`GET /v1/conventions`, `/v1/conventions/{slug}`, `/v1/conventions/{slug}/schedule`, and immutable current-revision `/v1/editions/{id}/schedule/{revision}`, plus `/health`) from the admin-owned catalog D1 through `apps/api/src/catalog.ts`, the only module allowed to touch `CATALOG_DB` (a test enforces it). The website serves its own waitlist and health endpoints. All public catalog endpoints live on the API Worker. Planned on the same Worker: tRPC + Better-Auth (pin >=1.6.x, per-request factory), KV cache, Queues. **No RLS in D1** — all authorization happens in the Worker/tRPC layer. Public assets live in the separate `conpaws-cdn` R2 bucket on **cdn.conpaws.com**; it is not bound to this public Worker.

## Emergency takedown

`GET /v1/editions/{id}/schedule/{revision}` is cached `public, immutable` for one year, and the handler only serves that URL while it is the con's current published revision. The list and slug routes, and their 404s, use a 30-second edge cache. `stale-while-revalidate` on those responses does not extend that at the edge when `s-maxage` is set.

Catalog responses set `Cache-Tag`: `catalog-index` on the list, and the convention id plus slug on the convention and schedule routes, including those 404s. `purge` on this Worker's default entrypoint (`src/index.ts`) calls Workers cache purge for those tags. The admin console calls it through the `CATALOG_API` service binding after a publish or restore commits. A named entrypoint would purge a different cache and leave `/v1` stale. A rate-limited purge returns `success: false`; the console logs it and still finishes the publish. A zone purge does not clear Workers Cache.

Do not set `crossVersionCache` on the API Worker in `packages/infra/alchemy.run.ts`. The cache stays version-scoped, so a same-SHA `workflow_dispatch` redeploy of the current `main` SHA on `.github/workflows/deploy-web.yml` still drops it when a purge does not land. That redeploy waits for production approval.

### Database Schema

The local expo-sqlite/Drizzle schema in `apps/native/src/db/` contains `conventions`, `convention_events`, and `offline_queue`, plus versioned bootstrap/migration and repository tests. The planned cloud D1 schema includes `profiles`, `username_blocklist`, `convention_directory`, `shared_conventions`, `shared_events`, and `verification_requests`. Full cloud indexing rationale is in the Technical Blueprint's **Data Model, Auth & Profiles** page in Notion. D1 rules that shape the planned schema: index every queried column (billing counts scanned rows), 100 bound params per query (chunk bulk imports), `db.batch()` is the only transaction primitive, no RLS.
