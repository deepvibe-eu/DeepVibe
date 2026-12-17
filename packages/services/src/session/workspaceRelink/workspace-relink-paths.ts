import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";

// tsup/esbuild rewrites direct node:sqlite imports to the non-existent npm "sqlite" package.
const nodeRequire = createRequire(
  typeof import.meta.url === "string" && import.meta.url
    ? import.meta.url
    : join(process.cwd(), "package.json"),
);
const { DatabaseSync } = nodeRequire("node:sqlite") as typeof import("node:sqlite");
type Db = InstanceType<typeof DatabaseSync>;

export function projectIdFromDirectory(directory: string): string {
  const slug =
    directory
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "default";
  return `proj_${slug}`;
}

export function projectMemoryDirName(directory: string): string {
  const resolved = resolve(directory);
  const keySource = process.platform === "win32" ? resolved.toLowerCase() : resolved;
  const hash = createHash("sha256").update(keySource).digest("hex").slice(0, 16);
  const slug =
    basename(resolved)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "project";
  return `${slug}-${hash}`;
}

export function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

export function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(",");
}

export function openDb(path: string): Db {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON");
  db.exec("PRAGMA busy_timeout=5000");
  return db;
}

export function tableCount(db: Db, table: string): number {
  const row = db.prepare(`SELECT count(*) AS n FROM ${quoteIdentifier(table)}`).get() as
    | { n: number }
    | undefined;
  return Number(row?.n ?? 0);
}

export function relatedSessionTables(db: Db): string[] {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")
    .all() as Array<{ name: string }>;
  const out: string[] = [];
  for (const { name } of tables) {
    if (name === "session" || name === "schema_migration") continue;
    const columns = db.prepare(`PRAGMA table_info(${quoteIdentifier(name)})`).all() as Array<{
      name: string;
    }>;
    if (columns.some((column) => column.name === "session_id")) {
      out.push(name);
    }
  }
  return out;
}

export function replaceExactPath(value: unknown, oldPath: string, newPath: string): unknown {
  if (typeof value === "string") return value === oldPath ? newPath : value;
  if (Array.isArray(value)) return value.map((item) => replaceExactPath(item, oldPath, newPath));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const nextKey = key === oldPath ? newPath : key;
      if (key === "workspacePath" && typeof item === "string" && item === oldPath) {
        out[nextKey] = newPath;
      } else {
        out[nextKey] = replaceExactPath(item, oldPath, newPath);
      }
    }
    return out;
  }
  return value;
}

export function backupSqlite(db: Db, destination: string): void {
  mkdirSync(dirname(destination), { recursive: true });
  const escaped = destination.replaceAll("'", "''");
  db.exec(`VACUUM INTO '${escaped}'`);
}
