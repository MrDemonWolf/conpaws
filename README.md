# ConPaws

A local-first furry convention companion: Expo mobile app, Next.js website and
admin console, with a Cloudflare Workers catalog API.

Project documentation, design notes, release guides and grades live in Notion:

- [ConPaws project home and report card](https://app.notion.com/p/3c8d61481c7b819d9d25c742524b4dc1)
- [Documentation library and source archive](https://app.notion.com/p/408d61481c7b818fb113ee3e0d930cb8)

## Local development

Use Bun 1.4.4 and Node 22.13.1, pinned in this repository.

```bash
bun install --frozen-lockfile
bun dev
```

Website: `http://localhost:3001`. Admin: `http://localhost:3003`.
Native runs through the Expo development server.

```bash
bun run test
bun check-types
bun lint
bun run security:audit
```

Read [AGENTS.md](AGENTS.md) for repository constraints and the index of scoped
`AGENTS.md` files for each app/package. App-specific setup and release procedures
are in the Notion documentation library. Production deploys
run only through GitHub Actions on `main` after CI; do not deploy from a laptop.

## License

ConPaws is source-available under the **Business Source License 1.1** (see
[LICENSE](LICENSE)). Copyright © 2025-2026 MrDemonWolf, Inc.

- You may read, copy, modify and redistribute the code, and use it for
  non-production work such as testing and development.
- Production use is reserved to MrDemonWolf, Inc. The one exception is personal,
  non-commercial use on your own devices (the Additional Use Grant). Running
  ConPaws for other people, as a hosted service or a published app, is not
  licensed.
- Each version converts to the **Apache License 2.0** four years after it is
  published.

Versions published before December 4, 2026 were released under MIT (until
August 24, 2026) and then GPL-3.0-or-later. Anyone who received one of those
versions keeps those rights for that version.

**Trademarks and brand art are not licensed.** The names "ConPaws" and
"MrDemonWolf", the wolf mark and all logos and brand artwork belong to
MrDemonWolf, Inc. and are not covered by the LICENSE. Forks must use a
different name and logo.
