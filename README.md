# ConPaws

A local-first furry convention companion for iOS and Android, with offline
schedules, event reminders, and an Apple Watch companion. It includes a Next.js
website and admin console, with a Cloudflare Workers catalog API.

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
- Before the Change Date, an individual may use the code in production for
  their own personal, non-commercial use on devices they control. Any other
  production use, including operating a service for another person or
  organization, free or paid, requires a separate license from
  MrDemonWolf, Inc.
- Each version converts to the **Apache License 2.0** four years after it is
  first publicly distributed under the BSL.

Versions published before this change keep the license in their own LICENSE
file, and anyone may still use them under it: MIT (October 19 to November 25,
2025, and March 14 to August 24, 2026), then GPL-3.0-or-later. Commits from
November 26, 2025 to March 13, 2026 have no LICENSE file.

**Names, logos and brand art are not licensed.** ConPaws, ConPaws+, and
MrDemonWolf are not registered trademarks. Nathanial Henniges owns
MrDemonWolf, Inc. in full and owns the MrDemonWolf, Inc. company name and
MrDemonWolf logo artwork. The names, logos, and brand artwork are excluded
from the source-code license. Forks must use a different name and logo; they
may say they are "based on ConPaws".
