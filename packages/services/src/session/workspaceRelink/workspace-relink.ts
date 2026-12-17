import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  backupSqlite,
  openDb,
  placeholders,
  projectIdFromDirectory,
  projectMemoryDirName,
  quoteIdentifier,
  relatedSessionTables,
  replaceExactPath,
  tableCount,
} from "./workspace-relink-paths.js";

interface RelinkOptions {
  from: string;
  to: string;
  dataRoot: string;
  backupDir?: string;
  apply: boolean;
  dryRun: boolean;
  json: boolean;
  skipSettings?: boolean;
}

interface RelinkResult {
  ok: boolean;
  dryRun: boolean;
  oldPath: string;
  newPath: string;
  oldProjectIds: string[];
  newProjectId: string;
  sessions: number;
  tasks: number;
  archived: number;
  pinned: number;
  groupMembers: number;
  automations: number;
  backupDir?: string;
}

export function relinkLocalWorkspace(options: RelinkOptions): RelinkResult {
  const sessionDbPath = join(options.dataRoot, "cli", "db", "db.sqlite");
  const tasksDbPath = join(options.dataRoot, "v2", "tasks-index.sqlite");
  const settingPath = join(options.dataRoot, "v2", "setting.json");
  for (const required of [sessionDbPath, tasksDbPath]) {
    if (!existsSync(required)) {
      throw new Error(`database not found: ${required}`);
    }
  }

  const oldPath = resolve(options.from);
  const newPath = resolve(options.to);
  if (oldPath === newPath) {
    throw new Error("--from and --to are identical");
  }
  // 旧目录可以已被移动/删除（这正是恢复场景）；新目录必须是真实存在的目录。
  if (!existsSync(newPath) || !statSync(newPath).isDirectory()) {
    throw new Error(`target directory does not exist: ${newPath}`);
  }
  const oldPid = projectIdFromDirectory(oldPath);
  const newPid = projectIdFromDirectory(newPath);

  const sessionDb = openDb(sessionDbPath);
  const tasksDb = openDb(tasksDbPath);
  try {
    const oldProjectRows = sessionDb
      .prepare("SELECT DISTINCT project_id FROM session WHERE directory = ?")
      .all(oldPath) as Array<{ project_id: string }>;
    const oldProjectIds = new Set(oldProjectRows.map((row) => row.project_id));
    oldProjectIds.add(oldPid);

    const sessionRows = sessionDb
      .prepare(
        `SELECT id, project_id, workspace_id, directory, path FROM session
         WHERE directory = ? OR project_id IN (${placeholders(oldProjectIds.size)})`,
      )
      .all(oldPath, ...oldProjectIds) as Array<{
      id: string;
      project_id: string;
      workspace_id: string | null;
      directory: string;
      path: string | null;
    }>;
    const sessionIds = sessionRows.map((row) => row.id);
    const remoteSessions = sessionRows.filter((row) => row.workspace_id !== null).map((row) => row.id);
    const oddPathSessions = sessionRows
      .filter((row) => row.path !== null && row.path !== oldPath)
      .map((row) => row.id);
    if (remoteSessions.length > 0) {
      throw new Error(`refusing relink: remote workspace sessions found (${remoteSessions.slice(0, 3).join(", ")})`);
    }
    if (oddPathSessions.length > 0) {
      throw new Error(`refusing relink: session path does not match --from (${oddPathSessions.slice(0, 3).join(", ")})`);
    }

    const targetSessions = sessionDb
      .prepare("SELECT count(*) AS n FROM session WHERE directory = ? OR project_id = ?")
      .get(newPath, newPid) as { n: number };
    if (Number(targetSessions.n) > 0) {
      throw new Error(`refusing relink: target already has ${targetSessions.n} sessions`);
    }
    const targetTables = [
      "tasks",
      "task_group_members",
      "automations",
      "off_peak_tasks",
      "task_group_workspace_bootstraps",
    ];
    for (const table of targetTables) {
      const row = tasksDb
        .prepare(`SELECT count(*) AS n FROM ${quoteIdentifier(table)} WHERE workspace_key = ?`)
        .get(newPath) as { n: number };
      if (Number(row.n) > 0) {
        throw new Error(`refusing relink: target workspace key already has ${row.n} rows in ${table}`);
      }
    }

    const oldProjectIdList = [...oldProjectIds];
    const localSettingTarget = sessionDb
      .prepare("SELECT count(*) AS n FROM local_setting WHERE scope = 'project' AND scope_id = ?")
      .get(newPid) as { n: number };
    if (Number(localSettingTarget.n) > 0) {
      throw new Error("refusing relink: target project already has local settings");
    }
    const permissionTarget = sessionDb
      .prepare("SELECT count(*) AS n FROM permission WHERE project_id = ?")
      .get(newPid) as { n: number };
    if (Number(permissionTarget.n) > 0) {
      throw new Error("refusing relink: target project already has permissions");
    }

    const taskRows = tasksDb
      .prepare("SELECT task_id, archived, pinned, meta_json FROM tasks WHERE workspace_key = ?")
      .all(oldPath) as Array<{ task_id: string; archived: number; pinned: number; meta_json: string | null }>;
    const groupMembers = tableCountWhere(tasksDb, "task_group_members", "workspace_key", oldPath);
    const automations = tableCountWhere(tasksDb, "automations", "workspace_key", oldPath);
    const archived = taskRows.filter((row) => Number(row.archived) !== 0).length;
    const pinned = taskRows.filter((row) => Number(row.pinned) !== 0).length;

    const relatedTables = relatedSessionTables(sessionDb);
    const sessionTablesBefore = Object.fromEntries(
      ["session", "input_history", "local_setting", "permission", ...relatedTables].map((table) => [
        table,
        tableCount(sessionDb, table),
      ]),
    );
    const taskTablesBefore = Object.fromEntries(
      [
        "tasks",
        "task_group_members",
        "automations",
        "off_peak_tasks",
        "task_group_workspace_bootstraps",
        "task_group_view_node_orders",
        "task_groups",
      ].map((table) => [table, tableCount(tasksDb, table)]),
    );

    const memoryRoot = join(options.dataRoot, "cli", "memories", "projects");
    const oldMemoryDir = join(memoryRoot, projectMemoryDirName(oldPath));
    const newMemoryDir = join(memoryRoot, projectMemoryDirName(newPath));
    const memoryDirConflict = existsSync(oldMemoryDir) && existsSync(newMemoryDir);
    if (memoryDirConflict) {
      throw new Error(`refusing relink: target project memory directory already exists: ${newMemoryDir}`);
    }

    const result: RelinkResult = {
      ok: true,
      dryRun: options.dryRun,
      oldPath,
      newPath,
      oldProjectIds: oldProjectIdList,
      newProjectId: newPid,
      sessions: sessionIds.length,
      tasks: taskRows.length,
      archived,
      pinned,
      groupMembers,
      automations,
    };
    if (!options.apply) {
      return result;
    }

    const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
    const backupDir = options.backupDir
      ? resolve(options.backupDir)
      : join(options.dataRoot, "backups", `relink-${stamp}`);
    mkdirSync(backupDir, { recursive: true });
    if (existsSync(join(backupDir, "db.sqlite"))) {
      throw new Error(`backup target already exists: ${backupDir}`);
    }
    backupSqlite(sessionDb, join(backupDir, "db.sqlite"));
    backupSqlite(tasksDb, join(backupDir, "tasks-index.sqlite"));
    if (existsSync(settingPath)) {
      copyFileSync(settingPath, join(backupDir, "setting.json"));
    }
    if (existsSync(oldMemoryDir)) {
      cpSync(oldMemoryDir, join(backupDir, "project-memory"), { recursive: true });
    }
    result.backupDir = backupDir;

    // Session DB transaction.
    sessionDb.exec("BEGIN");
    try {
      const ph = placeholders(sessionIds.length);
      sessionDb
        .prepare(
          `UPDATE session SET project_id = ?, directory = ?, path = CASE WHEN path IS NULL THEN NULL ELSE ? END
           WHERE id IN (${ph})`,
        )
        .run(newPid, newPath, newPath, ...sessionIds);
      for (const oldProjectId of oldProjectIdList) {
        sessionDb
          .prepare("UPDATE input_history SET project_id = ? WHERE project_id = ?")
          .run(newPid, oldProjectId);
        sessionDb
          .prepare("UPDATE local_setting SET scope_id = ? WHERE scope = 'project' AND scope_id = ?")
          .run(newPid, oldProjectId);
        sessionDb
          .prepare("UPDATE permission SET project_id = ? WHERE project_id = ?")
          .run(newPid, oldProjectId);
      }
      sessionDb.exec("COMMIT");
    } catch (error) {
      sessionDb.exec("ROLLBACK");
      throw error;
    }

    // Tasks index transaction.
    tasksDb.exec("BEGIN");
    try {
      for (const row of taskRows) {
        let meta: Record<string, unknown> = {};
        if (row.meta_json) {
          try {
            const parsed: unknown = JSON.parse(row.meta_json);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              meta = parsed as Record<string, unknown>;
            }
          } catch {
            meta = {};
          }
        }
        meta.workspacePath = newPath;
        tasksDb
          .prepare(
            `UPDATE tasks SET workspace_key = ?, workspace_path = ?, meta_json = ?
             WHERE workspace_key = ? AND task_id = ?`,
          )
          .run(newPath, newPath, JSON.stringify(meta), oldPath, row.task_id);
      }
      for (const table of ["task_group_members", "automations", "off_peak_tasks"]) {
        tasksDb
          .prepare(
            `UPDATE ${quoteIdentifier(table)} SET workspace_key = ?, workspace_path = ? WHERE workspace_key = ?`,
          )
          .run(newPath, newPath, oldPath);
      }
      tasksDb
        .prepare("UPDATE task_group_workspace_bootstraps SET workspace_key = ? WHERE workspace_key = ?")
        .run(newPath, oldPath);
      const viewRows = tasksDb
        .prepare("SELECT node_type, node_key FROM task_group_view_node_orders WHERE node_type = 'task'")
        .all() as Array<{ node_type: string; node_key: string }>;
      for (const row of viewRows) {
        let parsed: unknown;
        try {
          parsed = JSON.parse(row.node_key);
        } catch {
          continue;
        }
        if (!Array.isArray(parsed) || parsed[0] !== oldPath) continue;
        const nextKey = JSON.stringify([newPath, ...parsed.slice(1)]);
        const target = tasksDb
          .prepare(
            "SELECT count(*) AS n FROM task_group_view_node_orders WHERE node_type = ? AND node_key = ?",
          )
          .get(row.node_type, nextKey) as { n: number };
        if (Number(target.n) > 0) {
          throw new Error(`refusing relink: target view node order already exists: ${nextKey}`);
        }
        tasksDb
          .prepare(
            "UPDATE task_group_view_node_orders SET node_key = ?, updated_at = ? WHERE node_type = ? AND node_key = ?",
          )
          .run(nextKey, Date.now(), row.node_type, row.node_key);
      }
      tasksDb.exec("COMMIT");
    } catch (error) {
      tasksDb.exec("ROLLBACK");
      throw error;
    }

    if (!options.skipSettings && existsSync(settingPath)) {
      const parsed: unknown = JSON.parse(readFileSync(settingPath, "utf-8"));
      writeFileSync(settingPath, `${JSON.stringify(replaceExactPath(parsed, oldPath, newPath), null, 2)}\n`);
    }
    if (existsSync(oldMemoryDir)) {
      mkdirSync(dirname(newMemoryDir), { recursive: true });
      renameSync(oldMemoryDir, newMemoryDir);
    }

    // Verification.
    const sessionTablesAfter = Object.fromEntries(
      Object.keys(sessionTablesBefore).map((table) => [table, tableCount(sessionDb, table)]),
    );
    const taskTablesAfter = Object.fromEntries(
      Object.keys(taskTablesBefore).map((table) => [table, tableCount(tasksDb, table)]),
    );
    if (JSON.stringify(sessionTablesBefore) !== JSON.stringify(sessionTablesAfter)) {
      throw new Error(
        `session DB row counts changed: ${JSON.stringify(sessionTablesBefore)} -> ${JSON.stringify(sessionTablesAfter)}`,
      );
    }
    if (JSON.stringify(taskTablesBefore) !== JSON.stringify(taskTablesAfter)) {
      throw new Error(
        `tasks index row counts changed: ${JSON.stringify(taskTablesBefore)} -> ${JSON.stringify(taskTablesAfter)}`,
      );
    }
    const oldSessionLeft = sessionDb
      .prepare("SELECT count(*) AS n FROM session WHERE directory = ?")
      .get(oldPath) as { n: number };
    if (Number(oldSessionLeft.n) !== 0) {
      throw new Error(`verification failed: ${oldSessionLeft.n} sessions still point at old path`);
    }
    const oldTaskLeft = tasksDb
      .prepare("SELECT count(*) AS n FROM tasks WHERE workspace_key = ?")
      .get(oldPath) as { n: number };
    if (Number(oldTaskLeft.n) !== 0) {
      throw new Error(`verification failed: ${oldTaskLeft.n} tasks still point at old key`);
    }
    const integritySession = sessionDb.prepare("PRAGMA integrity_check").get() as Record<string, string>;
    const integrityTasks = tasksDb.prepare("PRAGMA integrity_check").get() as Record<string, string>;
    if (Object.values(integritySession)[0] !== "ok" || Object.values(integrityTasks)[0] !== "ok") {
      throw new Error("verification failed: integrity_check did not return ok");
    }
    const fkSession = sessionDb.prepare("PRAGMA foreign_key_check").all();
    const fkTasks = tasksDb.prepare("PRAGMA foreign_key_check").all();
    if (fkSession.length > 0 || fkTasks.length > 0) {
      throw new Error("verification failed: foreign_key_check reported violations");
    }
    return result;
  } finally {
    sessionDb.close();
    tasksDb.close();
  }
}

function tableCountWhere(db: DatabaseSync, table: string, column: string, value: string): number {
  const row = db
    .prepare(`SELECT count(*) AS n FROM ${quoteIdentifier(table)} WHERE ${quoteIdentifier(column)} = ?`)
    .get(value) as { n: number } | undefined;
  return Number(row?.n ?? 0);
}
