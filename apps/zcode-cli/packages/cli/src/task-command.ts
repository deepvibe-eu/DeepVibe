import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { VIBE_DATA_DIR_NAME } from "@zcode/shared";
import type { RunContext } from "@zcode/shared-types";
import { openDb, projectIdFromDirectory } from "./workspace-relink-paths.js";

const USAGE = `Usage:
  zcode task move --id <task-id> --to <workspace-path> [options]

Moves a single local task (session, history and task-index entry) to another
workspace directory. The target directory must exist. Tasks targeted by an
automation are refused. DeepVibe should be closed while applying.

Options:
  --id <task-id>       task/session id (e.g. sess_...)
  --from <path>        source workspace path (optional; required if task id is ambiguous)
  --to <path>          target workspace directory
  --data-root <dir>    data root (default: <home>/${VIBE_DATA_DIR_NAME})
  --dry-run            validate and print the plan without writing
  --apply              apply the move (SQLite transactions)
  --json               machine-readable output
  --help, -h           show this help
`;

const DATA_BASE_DIR = process.env.ZCODE_DATA_BASE_DIR?.trim() || process.env.HOME?.trim() || homedir();
const DEFAULT_DATA_ROOT = join(DATA_BASE_DIR, VIBE_DATA_DIR_NAME);

export async function runTaskCommand(ctx: RunContext, args: string[] = ctx.argv.slice(1)): Promise<number> {
  if (!args[0] || args[0] === "--help" || args[0] === "-h") {
    ctx.stdout.write(USAGE);
    return args[0] ? 0 : 1;
  }
  if (args[0] !== "move") {
    ctx.stderr.write(`Unknown task command: ${args[0]}\n\n${USAGE}`);
    return 1;
  }
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: args.slice(1),
      options: {
        id: { type: "string" },
        from: { type: "string" },
        to: { type: "string" },
        "data-root": { type: "string" },
        "dry-run": { type: "boolean" },
        apply: { type: "boolean" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    ctx.stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n\n${USAGE}`);
    return 1;
  }
  if (parsed.values.help) {
    ctx.stdout.write(USAGE);
    return 0;
  }
  const idValue = parsed.values.id;
  const toRaw = parsed.values.to;
  const taskId = typeof idValue === "string" ? idValue.trim() : undefined;
  const toValue = typeof toRaw === "string" ? toRaw.trim() : undefined;
  if (!taskId || !toValue) {
    ctx.stderr.write(`--id and --to are required\n\n${USAGE}`);
    return 1;
  }
  if (parsed.values.apply === true && parsed.values["dry-run"] === true) {
    ctx.stderr.write("--apply and --dry-run cannot be combined\n");
    return 1;
  }
  const apply = parsed.values.apply === true;
  const dataRootValue = parsed.values["data-root"];
  const dataRoot =
    typeof dataRootValue === "string" && dataRootValue.trim() ? resolve(dataRootValue) : DEFAULT_DATA_ROOT;
  const fromPath = typeof parsed.values.from === "string" && parsed.values.from.trim()
    ? resolve(parsed.values.from)
    : undefined;
  const toPath = resolve(toValue);
  if (!existsSync(toPath) || !statSync(toPath).isDirectory()) {
    ctx.stderr.write(`Target directory does not exist: ${toPath}\n`);
    return 1;
  }
  const sessionDbPath = join(dataRoot, "cli", "db", "db.sqlite");
  const tasksDbPath = join(dataRoot, "v2", "tasks-index.sqlite");
  if (!existsSync(sessionDbPath) || !existsSync(tasksDbPath)) {
    ctx.stderr.write(`Databases not found under ${dataRoot}\n`);
    return 1;
  }

  const sessionDb = openDb(sessionDbPath);
  const tasksDb = openDb(tasksDbPath);
  try {
    const taskRows = tasksDb
      .prepare(
        fromPath
          ? "SELECT workspace_key, workspace_path, title, archived, pinned, meta_json FROM tasks WHERE task_id = ? AND workspace_key = ?"
          : "SELECT workspace_key, workspace_path, title, archived, pinned, meta_json FROM tasks WHERE task_id = ?",
      )
      .all(...(fromPath ? [taskId, fromPath] : [taskId])) as Array<{
      workspace_key: string;
      workspace_path: string;
      title: string | null;
      archived: number;
      pinned: number;
      meta_json: string | null;
    }>;
    if (taskRows.length === 0) throw new Error(`task not found: ${taskId}`);
    if (taskRows.length > 1) {
      throw new Error(`task id is ambiguous across workspaces (${taskRows.map((r) => r.workspace_key).join(", ")}); pass --from`);
    }
    const task = taskRows[0]!;
    const oldPath = resolve(task.workspace_path || task.workspace_key);
    if (oldPath === toPath) throw new Error("source and target workspace are identical");

    const automation = tasksDb
      .prepare("SELECT count(*) AS n FROM automations WHERE target_task_id = ?")
      .get(taskId) as { n: number };
    if (Number(automation.n) > 0) {
      throw new Error("refusing move: task is targeted by an automation");
    }

    const session = sessionDb
      .prepare("SELECT id, directory, workspace_id FROM session WHERE id = ?")
      .get(taskId) as { id: string; directory: string | null; workspace_id: string | null } | undefined;
    if (!session) throw new Error(`session not found in session DB: ${taskId}`);
    if (session.workspace_id !== null) throw new Error("refusing move: remote workspace sessions are not supported");
    const newProjectId = projectIdFromDirectory(toPath);
    const result = {
      taskId,
      title: task.title,
      oldPath,
      newPath: toPath,
      newProjectId,
      archived: Number(task.archived) !== 0,
      pinned: Number(task.pinned) !== 0,
      dryRun: !apply,
    };

    if (!apply) {
      if (parsed.values.json === true) ctx.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      else ctx.stdout.write(
        `Preview task move:\n  id: ${taskId}\n  title: ${task.title ?? "(untitled)"}\n  from: ${oldPath}\n  to:   ${toPath}\n  project: ${newProjectId}\nPreview only; pass --apply to write changes.\n`,
      );
      return 0;
    }

    sessionDb.exec("BEGIN");
    try {
      sessionDb
        .prepare(
          "UPDATE session SET project_id = ?, directory = ?, path = CASE WHEN path IS NULL THEN NULL ELSE ? END WHERE id = ?",
        )
        .run(newProjectId, toPath, toPath, taskId);
      sessionDb.prepare("UPDATE input_history SET project_id = ? WHERE session_id = ?").run(newProjectId, taskId);
      sessionDb.exec("COMMIT");
    } catch (error) {
      sessionDb.exec("ROLLBACK");
      throw error;
    }

    tasksDb.exec("BEGIN");
    try {
      let meta: Record<string, unknown> = {};
      if (task.meta_json) {
        try {
          const parsedMeta: unknown = JSON.parse(task.meta_json);
          if (parsedMeta && typeof parsedMeta === "object" && !Array.isArray(parsedMeta)) {
            meta = parsedMeta as Record<string, unknown>;
          }
        } catch {
          meta = {};
        }
      }
      meta.workspacePath = toPath;
      tasksDb
        .prepare(
          "UPDATE tasks SET workspace_key = ?, workspace_path = ?, meta_json = ? WHERE workspace_key = ? AND task_id = ?",
        )
        .run(toPath, toPath, JSON.stringify(meta), task.workspace_key, taskId);
      tasksDb
        .prepare(
          "UPDATE task_group_members SET workspace_key = ?, workspace_path = ? WHERE workspace_key = ? AND task_id = ?",
        )
        .run(toPath, toPath, task.workspace_key, taskId);
      const viewRows = tasksDb
        .prepare("SELECT node_type, node_key FROM task_group_view_node_orders WHERE node_type = 'task'")
        .all() as Array<{ node_type: string; node_key: string }>;
      for (const row of viewRows) {
        let parsedKey: unknown;
        try {
          parsedKey = JSON.parse(row.node_key);
        } catch {
          continue;
        }
        if (!Array.isArray(parsedKey) || parsedKey[0] !== task.workspace_key || parsedKey[1] !== taskId) continue;
        const nextKey = JSON.stringify([toPath, ...parsedKey.slice(1)]);
        const conflict = tasksDb
          .prepare("SELECT count(*) AS n FROM task_group_view_node_orders WHERE node_type = ? AND node_key = ?")
          .get(row.node_type, nextKey) as { n: number };
        if (Number(conflict.n) > 0) throw new Error("refusing move: target view order entry already exists");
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

    const leftInOld = tasksDb
      .prepare("SELECT count(*) AS n FROM tasks WHERE workspace_key = ? AND task_id = ?")
      .get(task.workspace_key, taskId) as { n: number };
    const moved = tasksDb
      .prepare("SELECT count(*) AS n FROM tasks WHERE workspace_key = ? AND task_id = ?")
      .get(toPath, taskId) as { n: number };
    if (Number(leftInOld.n) !== 0 || Number(moved.n) !== 1) {
      throw new Error("verification failed after task move");
    }

    if (parsed.values.json === true) ctx.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    else ctx.stdout.write(
      `Moved task ${taskId}:\n  from: ${oldPath}\n  to:   ${toPath}\n  project: ${newProjectId}\n`,
    );
    return 0;
  } catch (error) {
    ctx.stderr.write(`Error: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  } finally {
    sessionDb.close();
    tasksDb.close();
  }
}
