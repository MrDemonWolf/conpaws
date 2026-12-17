/**
 * A D1 stand-in for tests, on Node's built-in SQLite, with the real catalog
 * migrations applied. It runs the exact SQL the Worker sends, so tests catch
 * what a mocked `prepare` never would: a typo in a column, an upsert that does
 * not parse, a `changes()` that does not mean what the code assumes.
 *
 * Like D1 it enforces foreign keys, runs a batch as one transaction on one
 * connection, and rejects `undefined` as a bind value.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";

type SqliteValue = null | number | bigint | string | Uint8Array;

interface SqliteStatement {
  all(...params: SqliteValue[]): Record<string, unknown>[];
  run(...params: SqliteValue[]): {
    changes: number | bigint;
    lastInsertRowid: number | bigint;
  };
}

export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

// node:sqlite ships with Node 22.13+; @types/node 20 does not describe it.
const { DatabaseSync } = createRequire(import.meta.url)("node:sqlite") as {
  DatabaseSync: new (path: string) => SqliteDatabase;
};

const migrationsDir = join(
  fileURLToPath(new URL(".", import.meta.url)),
  "../../drizzle/migrations",
);

function toSqlite(value: unknown): SqliteValue {
  if (value === undefined) {
    throw new Error("D1_TYPE_ERROR: undefined is not a supported bind value");
  }
  if (value === null) return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (
    typeof value === "number" ||
    typeof value === "string" ||
    typeof value === "bigint"
  ) {
    return value;
  }
  if (value instanceof Uint8Array) return value;
  throw new Error(`Unsupported bind value: ${typeof value}`);
}

function sqliteStatement(sql: string, params: SqliteValue[]) {
  const bindings: SqliteValue[] = [];
  let hasNumberedParameters = false;
  const portableSql = sql.replace(/\?(\d+)/g, (_, number: string) => {
    hasNumberedParameters = true;
    const value = params[Number(number) - 1];
    if (value === undefined) {
      throw new Error(`D1_TYPE_ERROR: missing bind value for ?${number}`);
    }
    bindings.push(value);
    return "?";
  });

  // Node 22's built-in SQLite does not bind D1's numbered placeholders consistently.
  return hasNumberedParameters
    ? { sql: portableSql, params: bindings }
    : { sql, params };
}

function result(results: Record<string, unknown>[], changes: number) {
  return {
    results,
    success: true as const,
    meta: {
      changes,
      last_row_id: 0,
      duration: 0,
      rows_read: 0,
      rows_written: changes,
      changed_db: changes > 0,
      size_after: 0,
    },
  };
}

class TestStatement {
  constructor(
    private readonly sqlite: SqliteDatabase,
    readonly sql: string,
    private readonly params: SqliteValue[] = [],
  ) {}

  bind(...values: unknown[]) {
    return new TestStatement(this.sqlite, this.sql, values.map(toSqlite));
  }

  execute() {
    const normalized = sqliteStatement(this.sql, this.params);
    const statement = this.sqlite.prepare(normalized.sql);
    const returnsRows =
      /^\s*(SELECT|WITH|PRAGMA)\b/i.test(this.sql) ||
      /\bRETURNING\b/i.test(this.sql);
    if (returnsRows) {
      const rows = statement
        .all(...normalized.params)
        .map((row) => ({ ...row }));
      const isWrite = /^\s*(INSERT|UPDATE|DELETE)\b/i.test(this.sql);
      return result(rows, isWrite ? rows.length : 0);
    }
    const info = statement.run(...normalized.params);
    return result([], Number(info.changes));
  }

  async first<T = Record<string, unknown>>(column?: string) {
    const row = this.execute().results[0];
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }

  async all<T = Record<string, unknown>>() {
    return this.execute() as ReturnType<TestStatement["execute"]> & {
      results: T[];
    };
  }

  async run() {
    return this.execute();
  }

  async raw() {
    return this.execute().results.map((row) => Object.values(row));
  }
}

export interface TestCatalog {
  database: D1Database;
  sqlite: SqliteDatabase;
  /** Reads rows directly, for assertions. */
  rows<T = Record<string, unknown>>(sql: string, ...params: unknown[]): T[];
  /** Runs a statement directly, for setting up state. */
  exec(sql: string, ...params: unknown[]): void;
}

export function createTestCatalog(lastMigration = "9999"): TestCatalog {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const file of readdirSync(migrationsDir)
    .filter(
      (name) => name.endsWith(".sql") && name.slice(0, 4) <= lastMigration,
    )
    .sort()) {
    const text = readFileSync(join(migrationsDir, file), "utf8");
    for (const statement of text.split("--> statement-breakpoint")) {
      if (statement.trim()) sqlite.exec(statement);
    }
  }

  const database = {
    prepare: (sql: string) => new TestStatement(sqlite, sql),
    batch: async (statements: TestStatement[]) => {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map((statement) => statement.execute());
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 1, duration: 0 };
    },
  };

  return {
    database: database as unknown as D1Database,
    sqlite,
    rows: <T>(sql: string, ...params: unknown[]) =>
      sqlite
        .prepare(sql)
        .all(...params.map(toSqlite))
        .map((row) => ({ ...row })) as T[],
    exec: (sql: string, ...params: unknown[]) => {
      sqlite.prepare(sql).run(...params.map(toSqlite));
    },
  };
}

/**
 * Lets admin_members hold the `member` role, as the org-isolation migration
 * (0010, #160) will, so tests can show what this code does with a row left
 * behind by a rollback. SQLite cannot alter a CHECK, so the table is rebuilt
 * with foreign keys off: admin_sessions keeps its reference and cascade, and
 * the setup trigger is recreated. Does nothing once the migrations allow it.
 */
export function allowMemberRole(catalog: TestCatalog) {
  const [table] = catalog.rows<{ sql: string }>(
    "SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = 'admin_members'",
  );
  if (table?.sql.includes("'member'")) return;
  catalog.sqlite.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE admin_members_with_member (
      email text PRIMARY KEY NOT NULL,
      role text NOT NULL CHECK (role IN ('owner', 'editor', 'member')),
      status text DEFAULT 'active' NOT NULL CHECK (status IN ('active', 'disabled')),
      created_at integer NOT NULL,
      created_by text,
      display_name text
    );
    INSERT INTO admin_members_with_member
      SELECT email, role, status, created_at, created_by, display_name FROM admin_members;
    DROP TABLE admin_members;
    ALTER TABLE admin_members_with_member RENAME TO admin_members;
    CREATE TRIGGER admin_member_completes_setup AFTER INSERT ON admin_members
    BEGIN
      INSERT OR IGNORE INTO admin_setup (id, completed_at) VALUES (1, NEW.created_at);
    END;
    PRAGMA foreign_keys = ON;
  `);
}

export function addMember(
  catalog: TestCatalog,
  email: string,
  role: "owner" | "editor" | "member" = "editor",
  status: "active" | "disabled" = "active",
) {
  catalog.exec(
    "INSERT INTO admin_members (email, role, status, created_at) VALUES (?, ?, ?, ?)",
    email,
    role,
    status,
    0,
  );
}

export function addInvite(
  catalog: TestCatalog,
  email: string,
  input: { role?: "owner" | "editor"; expiresAt: number; invitedBy?: string },
) {
  catalog.exec(
    "INSERT INTO admin_invites (email, role, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
    email,
    input.role ?? "editor",
    input.invitedBy ?? "owner@example.com",
    0,
    input.expiresAt,
  );
}

export function addOrg(catalog: TestCatalog, id: string, name = id) {
  catalog.exec(
    "INSERT INTO organizations (id, name, created_at, created_by) VALUES (?, ?, 0, 'owner@example.com')",
    id,
    name,
  );
}

/** Adds an org membership; the address must already be in admin_members. */
export function addOrgMember(
  catalog: TestCatalog,
  orgId: string,
  email: string,
  orgRole: "org_owner" | "org_editor" = "org_editor",
) {
  catalog.exec(
    "INSERT INTO org_members (org_id, member_email, org_role, created_at, created_by) VALUES (?, ?, ?, 0, 'owner@example.com')",
    orgId,
    email,
    orgRole,
  );
}

export function addOrgInvite(
  catalog: TestCatalog,
  orgId: string,
  email: string,
  input: {
    orgRole?: "org_owner" | "org_editor";
    expiresAt: number;
    invitedBy?: string;
    createdAt?: number;
  },
) {
  catalog.exec(
    "INSERT INTO org_invites (org_id, email, org_role, invited_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    orgId,
    email,
    input.orgRole ?? "org_editor",
    input.invitedBy ?? "owner@example.com",
    input.createdAt ?? 0,
    input.expiresAt,
  );
}

/** A draft con, optionally maintained by an org. */
export function addConvention(
  catalog: TestCatalog,
  id: string,
  input: { orgId?: string | null } = {},
) {
  catalog.exec(
    `INSERT INTO conventions (id, slug, name, city, country, starts_on, ends_on, timezone, official_url, org_id, created_by, updated_by, created_at, updated_at)
     VALUES (?, ?, ?, 'City', 'US', '2030-01-01', '2030-01-02', 'UTC', 'https://example.com/', ?, 'owner@example.com', 'owner@example.com', 0, 0)`,
    id,
    `${id}-con`,
    `Con ${id}`,
    input.orgId ?? null,
  );
}
