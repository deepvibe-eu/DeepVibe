import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import { withPinnedNodePath } from "./mise-toolchain-env.mjs";
import { quoteArgsForWindowsShell } from "./spawn-command.mjs";

const requestedEnv = process.argv[2]?.trim().toLowerCase();
const agentBytecode = process.argv.slice(3).includes("--agent-bytecode");
const deepseekIdentity = process.argv.slice(3).includes("--deepseek");
const kimiIdentity = process.argv.slice(3).includes("--kimi");
const lamaIdentity = process.argv.slice(3).includes("--lama");
const klausIdentity = process.argv.slice(3).includes("--klaus");
const miniIdentity = process.argv.slice(3).includes("--mini");
const twinIdentity = process.argv.slice(3).includes("--twin");
if (requestedEnv !== "test" && requestedEnv !== "production") {
  console.error(
    "Usage: node scripts/dev-desktop-env.mjs <test|production> [--agent-bytecode] [--deepseek] [--kimi] [--lama] [--klaus] [--mini] [--twin]",
  );
  process.exit(1);
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";

function run(command, args) {
  return new Promise((resolveRun, rejectRun) => {
    // Windows 下 shell:true 只按空格拼接参数；仓库路径含空格（如 E:\Z Code\...）时
    // node <script> 的脚本路径会被 cmd 截断成 E:\Z 并报 Cannot find module，因此先补引号。
    const spawnArgs = process.platform === "win32" ? quoteArgsForWindowsShell(args) : args;
    const child = spawn(command, spawnArgs, {
      cwd: repoRoot,
      env: withPinnedNodePath(
        {
          ...process.env,
          ZCODE_ENV: requestedEnv,
          ZCODE_DEEPSEEK_IDENTITY: deepseekIdentity ? "1" : "0",
          ZCODE_KIMI_IDENTITY: kimiIdentity ? "1" : "0",
          ZCODE_LAMA_IDENTITY: lamaIdentity ? "1" : "0",
          ZCODE_KLAUS_IDENTITY: klausIdentity ? "1" : "0",
          ZCODE_MINI_IDENTITY: miniIdentity ? "1" : "0",
          ZCODE_TWIN_IDENTITY: twinIdentity ? "1" : "0",
          ZCODE_DESKTOP_AGENT_BYTECODE: agentBytecode ? "1" : "0",
        },
        process.execPath,
      ),
      stdio: "inherit",
      // Windows .cmd/.bat executables (pnpm.cmd, npm.cmd, etc.) require shell: true
      shell: process.platform === "win32",
    });

    child.on("error", rejectRun);
    child.on("exit", (code, signal) => {
      if (code === 0) {
        resolveRun();
        return;
      }
      rejectRun(
        new Error(
          signal
            ? `${command} exited with signal ${signal}`
            : `${command} exited with code ${code ?? "unknown"}`,
        ),
      );
    });
  });
}

/** Dev hat kein electron-builder: Startmarke des Flavors vor dem Start ins Renderer-public legen. */
function syncFlavorStartupLogo() {
  const brandDir = resolve(repoRoot, "packages/ui/src/assets/brand");
  const source = kimiIdentity
    ? resolve(repoRoot, "packages/ui/src/assets/moonshot_white.png")
    : lamaIdentity
      ? resolve(repoRoot, "packages/ui/src/assets/Ollama.png")
      : klausIdentity
        ? resolve(repoRoot, "packages/ui/src/assets/Claude-mark.png")
        : miniIdentity
          ? resolve(repoRoot, "packages/ui/src/assets/MiniMax-splash.png")
          : twinIdentity
            ? resolve(brandDir, "twin-logo.png")
            : resolve(brandDir, "deepseek-whale-white.png");
  const targetDir = resolve(repoRoot, "packages/desktop/src/renderer/public");
  mkdirSync(targetDir, { recursive: true });
  copyFileSync(source, resolve(targetDir, "startup-logo.png"));
}

try {
  syncFlavorStartupLogo();
  // The public dev scripts delegate here instead of invoking the package's
  // `dev` lifecycle directly, so pnpm will not run `pre-dev` automatically.
  // Preserve its runtime-asset preparation and stale `out` cleanup explicitly
  // before rebuilding bundles or starting Electron.
  await run(pnpmCommand, ["--filter", "@zcode/desktop", "pre-dev"]);
  // On Windows, use "node" (resolved via PATHEXT) to avoid "C:\Program Files\..." space issues
  await run(process.platform === "win32" ? "node" : process.execPath, [
    resolve(repoRoot, "scripts/build-desktop-agent-cli.mjs"),
  ]);
  if (agentBytecode) {
    await run(process.platform === "win32" ? "node" : process.execPath, [
      resolve(repoRoot, "scripts/build-desktop-agent-bytecode.mjs"),
    ]);
  }
  await run(pnpmCommand, ["--filter", "@zcode/desktop", "dev:runtime"]);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
