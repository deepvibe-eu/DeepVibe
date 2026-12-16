#!/usr/bin/env node

import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { getBuildMetadata } from "./build-metadata.mjs";
import { desktopFlavorCdnSlugs } from "./desktop-product-identity.mjs";

const desktopRoot = resolve(import.meta.dirname, "..");
const defaultMockCdn = join(desktopRoot, "mock-cdn");
const defaultOut = join(desktopRoot, "dist", "cdn");

function usage() {
  console.log(
    [
      "Usage: node scripts/stage-cdn-assets.mjs [options]",
      "",
      "Options:",
      "  --version <version>   release version (default: build metadata / ZCODE_APP_VERSION)",
      "  --platform <name>     limit to one or more platforms (linux-x64, linux-arm64, darwin-x64, darwin-arm64)",
      "  --flavor <slug|key>   limit to one or more flavors (deepvibe, kimi, lama, klaus, mini, twin)",
      "  --mock-cdn <dir>      mock-cdn directory (default: packages/desktop/mock-cdn)",
      "  --out <dir>           staging directory (default: packages/desktop/dist/cdn)",
      "  --help                show this help",
    ].join("\n"),
  );
}

function parseArgs(argv) {
  const options = {
    mockCdn: process.env.ZCODE_MOCK_CDN_DIR?.trim() || defaultMockCdn,
    out: process.env.ZCODE_CDN_STAGE_DIR?.trim() || defaultOut,
    version: process.env.ZCODE_APP_VERSION?.trim() || undefined,
    platforms: [],
    slugs: [],
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error(`missing value for ${arg}`);
      }
      i += 1;
      return next;
    };
    if (arg === "--mock-cdn") options.mockCdn = value();
    else if (arg === "--out") options.out = value();
    else if (arg === "--version") options.version = value();
    else if (arg === "--platform") options.platforms.push(value());
    else if (arg === "--flavor") options.slugs.push(value());
    else if (arg === "--help" || arg === "-h") {
      usage();
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${arg}`);
    }
  }
  return options;
}

function sha256File(filePath) {
  return createHash("sha256").update(readFileSync(filePath)).digest("hex");
}

function stageFile(source, destination) {
  const sourceStat = statSync(source);
  if (existsSync(destination)) {
    const destStat = statSync(destination);
    if (destStat.dev === sourceStat.dev && destStat.ino === sourceStat.ino) {
      return;
    }
    rmSync(destination, { force: true });
  }
  mkdirSync(dirname(destination), { recursive: true });
  try {
    linkSync(source, destination);
  } catch (error) {
    if (error?.code === "EEXIST") {
      return;
    }
    if (!["EXDEV", "EPERM", "EACCES"].includes(error?.code)) {
      throw error;
    }
    copyFileSync(source, destination);
  }
}

function normalizeSlug(value, allSlugs) {
  const mapped = desktopFlavorCdnSlugs[value];
  if (mapped) {
    return mapped;
  }
  if (allSlugs.includes(value)) {
    return value;
  }
  throw new Error(
    `unknown flavor "${value}"; expected one of: ${Object.keys(desktopFlavorCdnSlugs).join(", ")}`,
  );
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const version = options.version || getBuildMetadata().appVersion;
  const mockCdn = resolve(options.mockCdn);
  const out = resolve(options.out);
  const releaseDir = join(mockCdn, "releases", version);
  if (!existsSync(releaseDir)) {
    throw new Error(`mock-cdn release not found: ${releaseDir}`);
  }

  const allSlugs = [...new Set(Object.values(desktopFlavorCdnSlugs))];
  const slugs = options.slugs.length
    ? [...new Set(options.slugs.map((value) => normalizeSlug(value, allSlugs)))]
    : allSlugs;
  const discoveredPlatforms = readdirSync(releaseDir)
    .filter((name) => /^manifest-.+\.json$/.test(name))
    .map((name) => name.slice("manifest-".length, -".json".length))
    .sort();
  const platforms = options.platforms.length
    ? [...new Set(options.platforms)]
    : discoveredPlatforms;
  if (platforms.length === 0) {
    throw new Error(`no manifest-*.json found in ${releaseDir}`);
  }

  const hashCache = new Map();
  const verifiedComponents = new Set();
  const stagedInodes = new Map();
  let manifestCount = 0;
  let componentCount = 0;
  let logicalBytes = 0;

  for (const platform of platforms) {
    const manifestName = `manifest-${platform}.json`;
    const manifestSource = join(releaseDir, manifestName);
    if (!existsSync(manifestSource)) {
      throw new Error(`manifest not found: ${manifestSource}`);
    }
    const manifest = JSON.parse(readFileSync(manifestSource, "utf-8"));
    if (manifest.appVersion && manifest.appVersion !== version) {
      throw new Error(
        `manifest version mismatch for ${platform}: ${manifest.appVersion} !== ${version}`,
      );
    }
    const components = Array.isArray(manifest.components) ? manifest.components : [];
    for (const component of components) {
      const artifactPath = component?.artifactPath;
      if (!artifactPath) {
        throw new Error(`component without artifactPath in ${manifestName}`);
      }
      const source = join(mockCdn, artifactPath);
      if (!existsSync(source)) {
        throw new Error(`component missing in mock-cdn: ${source}`);
      }
      const expected = String(component.sha256 ?? "").toLowerCase();
      if (expected && !verifiedComponents.has(source)) {
        const actual = hashCache.get(source) ?? sha256File(source);
        hashCache.set(source, actual);
        if (actual.toLowerCase() !== expected) {
          throw new Error(
            `sha256 mismatch for ${artifactPath}: expected ${expected}, got ${actual}`,
          );
        }
        verifiedComponents.add(source);
      }
    }

    for (const slug of slugs) {
      const releaseOut = join(out, slug, "zcode", "electron", "releases");
      const manifestDest = join(releaseOut, version, manifestName);
      stageFile(manifestSource, manifestDest);
      const manifestStat = statSync(manifestSource);
      stagedInodes.set(`${manifestStat.dev}:${manifestStat.ino}`, manifestStat.size);
      manifestCount += 1;
      logicalBytes += manifestStat.size;

      for (const component of components) {
        const artifactPath = component.artifactPath;
        const source = join(mockCdn, artifactPath);
        const destination = join(releaseOut, artifactPath);
        stageFile(source, destination);
        const componentStat = statSync(source);
        stagedInodes.set(`${componentStat.dev}:${componentStat.ino}`, componentStat.size);
        componentCount += 1;
        logicalBytes += componentStat.size;
      }
    }
    console.log(
      `[cdn] ${platform}: ${components.length} components staged for ${slugs.length} flavors`,
    );
  }

  const uniqueBytes = [...stagedInodes.values()].reduce((sum, size) => sum + size, 0);
  console.log(`[cdn] version=${version} flavors=${slugs.map((slug) => `/cdn/${slug}`).join(", ")}`);
  console.log(
    `[cdn] ${manifestCount} manifests, ${componentCount} component links (${(logicalBytes / 1024 / 1024).toFixed(1)} MB logical, ${(uniqueBytes / 1024 / 1024).toFixed(1)} MB unique)`,
  );
  console.log(`[cdn] staged in ${out}`);
}

main();
