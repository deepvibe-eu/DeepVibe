import { existsSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { getZCodeDataRootDir } from "../paths.js";
import { openDb, projectIdFromDirectory } from "./workspaceRelink/workspace-relink-paths.js";

export interface ZCodeTaskMoveResult {
  taskId: string;
  title: string | null;
  oldPath: string;
  newPath: string;
  newProjectId: string;
  archived: boolean;
  pinned: boolean;
}

/** Moves one local task/session and its task-index references to another workspace directory. */
export function moveLocalTask(params: {
  taskId: string;
  toWorkspacePath: string;
}): ZCodeTaskMoveResult {
  const dataRoot = getZCodeDataRootDir();
  const sessionDb = openDb(join(dataRoot, "cli", "db", "db.sqlite"));
  const tasksDb = openDb(join(dataRoot, "v2", "tasks-index.sqlite"));
  try {
    const task = tasksDb
      .prepare(
        "SELECT workspace_key, workspace_path, title, archived, pinned, meta_json FROM tasks WHERE task_id = ?",
      )
      .get(params.taskId) as
      | {
          workspace_key: string;
          workspace_path: string;
          title: string | null;
          archived: number;
          pinned: number;
          meta_json: string | null;
        }
      | undefined;
    if (!task) throw new Error(`task not found: ${params.taskId}`);
    const oldPath = resolve(task.workspace_path || task.workspace_key);
    const toPath = resolve(params.toWorkspacePath);
    if (!existsSync(toPath) || !statSync(toPath).isDirectory()) {
      throw new Error(`target directory does not exist: ${toPath}`);
    }
    if (oldPath === toPath) throw new Error("source and target workspace are identical");
    const automation = tasksDb
      .prepare("SELECT count(*) AS n FROM automations WHERE target_task_id = ?")
      .get(params.taskId) as { n: number };
    if (Number(automation.n) > 0) {
      throw new Error("refusing move: task is targeted by an automation");
    }
    const session = sessionDb
      .prepare("SELECT id, workspace_id FROM session WHERE id = ?")
      .get(params.taskId) as { id: string; workspace_id: string | null } | undefined;
    if (!session) throw new Error(`session not found: ${params.taskId}`);
    if (session.workspace_id !== null) {
      throw new Error("refusing move: remote workspace sessions are not supported");
    }
    const newProjectId = projectIdFromDirectory(toPath);

    sessionDb.exec("BEGIN");
    try {
      sessionDb
        .prepare(
          "UPDATE session SET project_id = ?, directory = ?, path = CASE WHEN path IS NULL THEN NULL ELSE ? END WHERE id = ?",
        )
        .run(newProjectId, toPath, toPath, params.taskId);
      sessionDb
        .prepare("UPDATE input_history SET project_id = ? WHERE session_id = ?")
        .run(newProjectId, params.taskId);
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
          const parsed: unknown = JSON.parse(task.meta_json);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            meta = parsed as Record<string, unknown>;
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
        .run(toPath, toPath, JSON.stringify(meta), task.workspace_key, params.taskId);
      tasksDb
        .prepare(
          "UPDATE task_group_members SET workspace_key = ?, workspace_path = ? WHERE workspace_key = ? AND task_id = ?",
        )
        .run(toPath, toPath, task.workspace_key, params.taskId);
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
        if (!Array.isArray(parsed) || parsed[0] !== task.workspace_key || parsed[1] !== params.taskId) {
          continue;
        }
        const nextKey = JSON.stringify([toPath, ...parsed.slice(1)]);
        const conflict = tasksDb
          .prepare("SELECT count(*) AS n FROM task_group_view_node_orders WHERE node_type = ? AND node_key = ?")
          .get(row.node_type, nextKey) as { n: number };
        if (Number(conflict.n) > 0) {
          throw new Error("refusing move: target view order entry already exists");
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

    const moved = tasksDb
      .prepare("SELECT count(*) AS n FROM tasks WHERE workspace_key = ? AND task_id = ?")
      .get(toPath, params.taskId) as { n: number };
    if (Number(moved.n) !== 1) throw new Error("verification failed after task move");
    return {
      taskId: params.taskId,
      title: task.title,
      oldPath,
      newPath: toPath,
      newProjectId,
      archived: Number(task.archived) !== 0,
      pinned: Number(task.pinned) !== 0,
    };
  } finally {
    sessionDb.close();
    tasksDb.close();
  }
}
