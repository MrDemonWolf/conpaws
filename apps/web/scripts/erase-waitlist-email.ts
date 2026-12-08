/**
 * Mark a waitlist row erased and retain only its address, consent wording, and
 * signup time as an unsubscribe/suppression record.
 * Usage from apps/web: bun scripts/erase-waitlist-email.ts person@example.com [--remote]
 * Defaults to local D1; --remote explicitly targets the deployed DB. Do not
 * run --remote without the owner's approval.
 */
import { spawnSync } from "node:child_process";

const EMAIL = /^[^\s'";]+@[^\s'";]+\.[^\s'";]+$/;

export function parseEraseArgs(args: readonly string[]) {
  const remote = args.includes("--remote");
  const positional = args.filter((arg) => !arg.startsWith("--"));
  const email = positional[0]?.trim().toLowerCase();
  if (positional.length !== 1 || !email || !EMAIL.test(email)) {
    throw new Error(
      "Usage: bun scripts/erase-waitlist-email.ts email@example.com [--remote]",
    );
  }
  if (args.some((arg) => arg.startsWith("--") && arg !== "--remote")) {
    throw new Error(
      "Usage: bun scripts/erase-waitlist-email.ts email@example.com [--remote]",
    );
  }
  return { email, remote };
}

/** One UPDATE. The address is escaped for a single-quoted SQL literal. */
export function eraseSql(email: string) {
  const escapedEmail = email.replaceAll("'", "''");
  return `UPDATE waitlist SET status = 'unsubscribed', confirmed_at = NULL, erased_at = unixepoch() * 1000, name = '', ip = NULL, ip_bucket = NULL, user_agent = NULL, country = NULL, referer = NULL, utm_source = NULL, utm_medium = NULL, utm_campaign = NULL WHERE email = '${escapedEmail}';`;
}

/**
 * How many rows wrangler says the command changed.
 * `d1 execute` exits 0 when an UPDATE matches nothing, so the caller must
 * refuse any result other than exactly one row.
 */
export function rowsChanged(output: string): number | null {
  const start = output.indexOf("[");
  const end = output.lastIndexOf("]");
  if (start === -1 || end < start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(output.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  let total = 0;
  for (const entry of parsed) {
    const changes = (entry as { meta?: { changes?: unknown } } | null)?.meta
      ?.changes;
    if (typeof changes !== "number" || !Number.isSafeInteger(changes)) {
      return null;
    }
    total += changes;
  }
  return total;
}

function main() {
  const { email, remote } = parseEraseArgs(process.argv.slice(2));
  const result = spawnSync(
    "bunx",
    [
      "wrangler",
      "d1",
      "execute",
      "DB",
      ...(remote ? ["--remote"] : ["--local"]),
      "--json",
      "--command",
      eraseSql(email),
    ],
    { encoding: "utf8" },
  );
  // Wrangler diagnostics can include the SQL and the address it contains.
  if (result.error || result.status !== 0) {
    console.error("Wrangler could not complete the waitlist update.");
    process.exit(result.status ?? 1);
  }

  const changes = rowsChanged(result.stdout ?? "");
  if (changes !== 1) {
    console.error(
      changes === 0
        ? "No waitlist row was updated. Check the address and whether this is the local or remote database."
        : "Could not confirm that a waitlist row was erased.",
    );
    process.exit(1);
  }
  console.log("Erased identifying fields from one waitlist row.");
}

const entry = process.argv[1] ?? "";
if (entry.endsWith("erase-waitlist-email.ts")) main();
