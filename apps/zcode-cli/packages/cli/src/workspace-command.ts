import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { VIBE_DATA_DIR_NAME } from "@zcode/shared";
import type { RunContext } from "@zcode/shared-types";
import { relinkLocalWorkspace } from "./workspace-relink.js";

const USAGE = `Usage:
  zcode workspace relink --from <old-path> --to <new-path> [options]

Changes the working directory of an existing local workspace without losing
sessions, messages, tasks, task groups, automations, archive flags or project
memory. DeepVibe must be closed while applying.

Options:
  --from <path>        current workspace directory
  --to <path>          new workspace directory
  --dry-run            validate and print the plan without writing
  --apply              apply the relink (a backup is written first)
  --data-root <dir>    data root (default: <home>/${VIBE_DATA_DIR_NAME})
  --backup-dir <dir>   backup directory (default: <data-root>/backups/relink-<timestamp>)
  --json               machine-readable output
  --help, -h           show this help
`;

const DATA_BASE_DIR = process.env.ZCODE_DATA_BASE_DIR?.trim() || process.env.HOME?.trim() || homedir();
const DEFAULT_DATA_ROOT = join(DATA_BASE_DIR, VIBE_DATA_DIR_NAME);

export async function runWorkspaceCommand(
  ctx: RunContext,
  args: string[] = ctx.argv.slice(1),
): Promise<number> {
  const subcommand = args[0];
  if (!subcommand || subcommand === "--help" || subcommand === "-h") {
    ctx.stdout.write(USAGE);
    return subcommand ? 0 : 1;
  }
  if (subcommand !== "relink") {
    ctx.stderr.write(`Unknown workspace command: ${subcommand}\n\n${USAGE}`);
    return 1;
  }

  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      args: args.slice(1),
      options: {
        from: { type: "string" },
        to: { type: "string" },
        "data-root": { type: "string" },
        "backup-dir": { type: "string" },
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
  if (parsed.positionals.length > 0) {
    ctx.stderr.write(`Unexpected argument: ${parsed.positionals[0]}\n\n${USAGE}`);
    return 1;
  }
  const from = parsed.values.from;
  const to = parsed.values.to;
  if (typeof from !== "string" || !from.trim() || typeof to !== "string" || !to.trim()) {
    ctx.stderr.write(`--from and --to are required\n\n${USAGE}`);
    return 1;
  }
  if (parsed.values.apply === true && parsed.values["dry-run"] === true) {
    ctx.stderr.write("--apply and --dry-run cannot be combined\n");
    return 1;
  }
  const apply = parsed.values.apply === true;
  const dryRun = !apply;
  const dataRootValue = parsed.values["data-root"];
  const dataRoot =
    typeof dataRootValue === "string" && dataRootValue.trim()
      ? resolve(dataRootValue)
      : DEFAULT_DATA_ROOT;
  const result = relinkLocalWorkspace({
    from,
    to,
    dataRoot,
    backupDir: typeof parsed.values["backup-dir"] === "string" ? parsed.values["backup-dir"] : undefined,
    apply,
    dryRun,
    json: parsed.values.json === true,
  });
  if (parsed.values.json === true) {
    ctx.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    ctx.stdout.write(
      [
        `${result.dryRun ? "Preview" : "Relinked"} workspace:`,
        `  from: ${result.oldPath}`,
        `  to:   ${result.newPath}`,
        `  project: ${result.oldProjectIds.join(", ")} -> ${result.newProjectId}`,
        `  sessions: ${result.sessions}, tasks: ${result.tasks} (archived ${result.archived}, pinned ${result.pinned}), group members: ${result.groupMembers}, automations: ${result.automations}`,
        ...(result.backupDir ? [`  backup: ${result.backupDir}`] : []),
        ...(result.dryRun ? ["Preview only; pass --apply to write changes."] : []),
      ].join("\n") + "\n",
    );
  }
  return 0;
}
