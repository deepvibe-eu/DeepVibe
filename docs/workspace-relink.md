# Workspace Relink Specification

## Overview

DeepVibe stores local workspaces by path in several places: `session.project_id` is derived from the
directory, the tasks index uses the path as `workspace_key`, and settings persist workspace paths.
Renaming, moving or re-creating a project folder therefore breaks the link between a project and its
sessions, tasks, groups, automations and history.

**Workspace relink** points an existing local project at a new directory without losing that data.

## Product Rule

- You can change the working directory of an existing **local** workspace.
- The selected target directory must exist. The old directory does not have to exist anymore; this is
  also the recovery path when a folder was moved or renamed externally.
- Relink never moves files on disk. It only updates DeepVibe's stored mapping and paths.
- If the target directory already belongs to another project (existing sessions or tasks), relink
  refuses with a conflict instead of merging two projects silently.
- Remote workspaces are out of scope for the first version (their identity/path is not a local
  directory path).
- Running sessions should be stopped before the relink; the UI asks for confirmation and the backend
  aborts if it can detect a non-idle session for the workspace.

## Data That Must Survive

| Store | Updated fields |
| --- | --- |
| Session DB (`<data>/cli/db/db.sqlite`) | `session.project_id`, `session.directory`, `session.path`; `input_history.project_id`; `local_setting.scope_id` for project scope; `permission.project_id` |
| Tasks index (`<data>/v2/tasks-index.sqlite`) | `tasks.workspace_key`, `tasks.workspace_path`, `tasks.meta_json.workspacePath`; `task_group_members`; `automations`; `off_peak_tasks`; `task_group_workspace_bootstraps`; `task_group_view_node_orders.node_key` |
| App settings (`<data>/v2/setting.json`) | `recentProjects`, `lastWorkspaceSession`, `lastActiveTaskByWorkspace` (and any other exact workspace-path value) |
| Project memory (`<data>/cli/memories/projects/`) | directory named `<slug>-<hash>` derived from the old path is moved to the new path hash |

Unchanged by design: session IDs, messages, parts, tool outputs, todos, task IDs, group IDs, task
grouping, automation definitions, archived/pinned state, and credential/config stores.

Existing path-derived project IDs that point at the same old directory (for example a legacy
`/home/me/...` ID and a newer `/home/modest/...` ID) are consolidated into the new directory's
project ID.

## Execution and Safety

1. Back up the session DB, tasks index, settings file and affected project-memory directories.
2. Refuse if the target workspace key or target project ID already has rows.
3. Run all SQLite updates in transactions and verify row counts and integrity in both databases.
4. Open workspace tabs/recents are updated by the caller; the UI reloads the workspace after a
   successful relink.
5. On any error, restore the backups and leave the old mapping untouched.

The migration logic is first exercised against a **copy** of the real DeepVibe data. Live data is
changed only after the copy proves that all counts, history, groups, automations and archived/pinned
flags are preserved.

## CLI (first slice)

```bash
zcode workspace relink --from <old-path> --to <new-path> [--dry-run | --apply] [--json] \
  [--data-root <dir>] [--backup-dir <dir>]
```

- Default is a preview; `--apply` writes consistent SQLite backups (`VACUUM INTO`) under
  `<data-root>/backups/relink-<timestamp>` before changing anything.
- The old directory may already be gone (recovery after a move); the target directory must exist.
- DeepVibe must be closed while applying. Open tabs/recents UI integration is still pending.
- Tested on copies of the live DeepVibe data (Hermes → test path, missing old path, target collision,
  backup restore).

## Acceptance

- After relinking a test workspace on a DB copy, every session/message/part/task/group/automation
  remains present and has the new path/key; no old key remains for that project.
- Target collision aborts without modifying either database.
- `PRAGMA integrity_check` and `PRAGMA foreign_key_check` are clean in session DB and tasks index.
- Running the procedure against the live data is done only with DeepVibe closed and with backups.

## Out of Scope (first version)

- Automatic/stable UUID project IDs (path-derived IDs remain, but are rewritten atomically).
- Remote workspace switching/relinking.
- Moving folders on disk.
- Merging two existing projects.
