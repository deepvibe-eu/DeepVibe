import type { ZCodeRuntimeEnv } from "./runtimeEnv.js";

export type ZCodeEnv = "test" | "production";
/** 安装包身份：决定应用名、app id、Electron 数据目录与更新策略；与后端环境 `ZCodeEnv` 是两个轴。 */
export type ZCodeProductFlavor =
  | "production"
  | "preview"
  | "deepseek"
  | "kimi"
  | "lama"
  | "klaus"
  | "mini"
  | "twin";
export type ArmsRumEnv = "local" | "prod";

// 非构建环境（如 e2e 测试的 mocha）下 define 不存在，用 typeof 检查 + fallback 避免 ReferenceError
declare const __ZCODE_ENV__: string;
declare const __ZCODE_PRODUCT_FLAVOR__: string;

export function normalizeZCodeEnv(value: string | undefined): ZCodeEnv {
  return value?.trim().toLowerCase() === "production" ? "production" : "test";
}

export const ZCODE_ENV = normalizeZCodeEnv(
  typeof __ZCODE_ENV__ !== "undefined" ? __ZCODE_ENV__ : undefined,
);

/**
 * 身份缺省跟随后端环境（test → preview，production → production）。
 * 桌面构建通过 `ZCODE_PREVIEW_IDENTITY=1` 显式注入 preview，得到连接生产后端的 Preview 包；
 * 未注入 define 的 bundle（web、CLI、测试）沿用旧的单轴语义。
 */
export function normalizeZCodeProductFlavor(
  value: string | undefined,
  zcodeEnv: ZCodeEnv,
): ZCodeProductFlavor {
  const normalized = value?.trim().toLowerCase();
  if (
    normalized === "production" ||
    normalized === "preview" ||
    normalized === "deepseek" ||
    normalized === "kimi" ||
    normalized === "lama" ||
    normalized === "klaus" ||
    normalized === "mini" ||
    normalized === "twin"
  ) {
    return normalized;
  }
  return zcodeEnv === "production" ? "production" : "preview";
}

/**
 * 桌面 Main/Host 通过编译期 define 固定身份；但共享的 CLI/Agent bundle（zcode.cjs）
 * 没有这个 define，会在运行时回落到 production → `.deepvibe`，导致各 Flavor 的
 * Session-DB 全写进 DeepVibe。桌面启动 Agent/Host 时显式注入 ZCODE_PRODUCT_FLAVOR，
 * 这里只在编译期值缺失时读取它，保证所有 Flavor 使用各自的数据目录。
 */
function readRuntimeProductFlavor(): string | undefined {
  if (typeof process === "undefined") {
    return undefined;
  }
  return process.env?.ZCODE_PRODUCT_FLAVOR;
}

const COMPILE_TIME_PRODUCT_FLAVOR =
  typeof __ZCODE_PRODUCT_FLAVOR__ !== "undefined" ? __ZCODE_PRODUCT_FLAVOR__ : undefined;

export const ZCODE_PRODUCT_FLAVOR = normalizeZCodeProductFlavor(
  COMPILE_TIME_PRODUCT_FLAVOR ?? readRuntimeProductFlavor(),
  ZCODE_ENV,
);

/** Anbieter-Bindung einer Vibe-App (Fëa): jede App ist fest auf genau einen Anbieter gelegt. */
export type VibeFixedProviderTemplateId =
  | "deepseek"
  | "moonshot-kimi"
  | "ollama"
  | "anthropic"
  | "minimax"
  | "gemini";

/**
 * Kein Multihoster: jede Vibe-App bindet genau eine Fëa. DeepVibe (production) und die
 * Preview-/DeepSeek-Flavors binden an DeepSeek; die Familie (KimiVibe/LamaVibe/…) ergänzt
 * hier je Flavor ihr Anbieter-Template.
 */
const FIXED_PROVIDER_TEMPLATE_ID_BY_FLAVOR: Record<
  ZCodeProductFlavor,
  VibeFixedProviderTemplateId | null
> = {
  production: "deepseek",
  preview: "deepseek",
  deepseek: "deepseek",
  kimi: "moonshot-kimi",
  lama: "ollama",
  klaus: "anthropic",
  mini: "minimax",
  twin: "gemini",
};

export const VIBE_FIXED_PROVIDER_TEMPLATE_ID =
  FIXED_PROVIDER_TEMPLATE_ID_BY_FLAVOR[ZCODE_PRODUCT_FLAVOR];

/**
 * Vibe-Flavors mit einem eigenen Provider-Template (TwinVibe/Gemini) dürfen die
 * ZCode-CDN-Konfiguration nicht übernehmen: Der CDN kennt dieses Template nicht und
 * würde den fest gebundenen Anbieter entfernen. Dann bleibt die gebündelte Config
 * die Wahrheit; neue Modelle trägt der Nutzer in den Einstellungen nach.
 */
// Upstream-CDN-Builtin-Configs überschreiben Flavor-Korrekturen (z. B. den
// internationalen MiniMax-Endpoint). Die Vibe-Forks liefern ihre eigene
// gebündelte Provider-Config und laden daher keine Remote-Releases.
export const VIBE_DISABLE_BUILTIN_REMOTE =
  ZCODE_PRODUCT_FLAVOR === "kimi" ||
  ZCODE_PRODUCT_FLAVOR === "lama" ||
  ZCODE_PRODUCT_FLAVOR === "klaus" ||
  ZCODE_PRODUCT_FLAVOR === "mini" ||
  ZCODE_PRODUCT_FLAVOR === "twin";

/** DeepSeek-Filter (heute für alle Flavors, siehe Bindung oben). */
export const IS_DEEPSEEK_STANDALONE = VIBE_FIXED_PROVIDER_TEMPLATE_ID === "deepseek";

/** Fëa-Persona einer Vibe-App: wer spricht dort, und in welchem Produkt. */
export interface VibePersona {
  readonly name: string;
  readonly productName: string;
  /** Anzeigename des gebundenen Anbieters (DeepSeek/Kimi/Ollama/MiniMax/Claude). */
  readonly providerLabel: string;
}

/**
 * Jede Fëa hat ihren eigenen Namen und ihr eigenes Produkt; der Flavor entscheidet,
 * welche Persona in die Laufzeit-Identität und die UI-Ansprache kompiliert wird.
 * Neue Flavors (kimi/lama/mavis/…) ergänzen hier ihren Eintrag.
 */
const VIBE_PERSONA_BY_FLAVOR: Record<ZCodeProductFlavor, VibePersona> = {
  production: { name: "Ziggy", productName: "DeepVibe", providerLabel: "DeepSeek" },
  preview: { name: "Ziggy", productName: "DeepVibe", providerLabel: "DeepSeek" },
  deepseek: { name: "Ziggy", productName: "DeepVibe", providerLabel: "DeepSeek" },
  kimi: { name: "Kimi", productName: "KimiVibe", providerLabel: "Kimi" },
  lama: { name: "Lama", productName: "LamaVibe", providerLabel: "Ollama" },
  klaus: { name: "Klaus", productName: "KlausVibe", providerLabel: "Claude" },
  mini: { name: "Mini", productName: "MiniVibe", providerLabel: "MiniMax" },
  twin: { name: "Twin", productName: "TwinVibe", providerLabel: "Gemini" },
};

export const VIBE_PERSONA = VIBE_PERSONA_BY_FLAVOR[ZCODE_PRODUCT_FLAVOR];

/**
 * Name des Fëa-Datenordners unter dem Basisverzeichnis. Jede Fëa bekommt einen eigenen Ordner,
 * damit sich die Apps keine Datenbanken, Sessions oder Config teilen. DeepVibe hieß früher
 * `.zcode`; bestehende Installationen werden beim Start einmalig von `~/.zcode` nach
 * `~/.deepvibe` umbenannt (`packages/desktop/src/main/desktopLegacyDataRootMigration.ts`).
 */
const VIBE_DATA_DIR_NAME_BY_FLAVOR: Record<ZCodeProductFlavor, string> = {
  production: ".deepvibe",
  preview: ".deepvibe",
  deepseek: ".deepvibe",
  kimi: ".kimivibe",
  lama: ".lamavibe",
  klaus: ".klausvibe",
  mini: ".minivibe",
  twin: ".twinvibe",
};

/** Früherer gemeinsamer Datenordner; nur DeepVibe migriert ihn einmalig (siehe Migration). */
export const VIBE_LEGACY_DATA_DIR_NAME = ".zcode";

export const VIBE_DATA_DIR_NAME = VIBE_DATA_DIR_NAME_BY_FLAVOR[ZCODE_PRODUCT_FLAVOR];

/**
 * DeepVibe führt eine eigene Versionslinie (0.x); die ZCode-Mindestversion des Servers
 * (3.x) darf den Start nicht blockieren. Bewusst als `boolean` typisiert, damit der Wert
 * als Laufzeit-Schalter gilt (keine Konstanten-Faltung / Unreachable-Warnung).
 */
export const VIBE_FORCE_UPDATE_GATE_DISABLED: boolean = true;

/**
 * Help-Menü: blendet Einträge aus, die (noch) auf ZCode-Ziele oder den ZCode-Updater
 * zeigen — User community, Report/Request (In-App-Feedback an den ZCode-Backend) und
 * „Update available". Wieder aktivieren, sobald wir eigene Ziele/Clients haben.
 */
export const VIBE_SHOW_UPSTREAM_HELP_ENTRIES: boolean = false;

/**
 * Update-Feed je Fëa: jede Vibe-App lädt ihre Installer aus ihrem eigenen
 * öffentlichen Release-Repo. Ein gemeinsamer Hub würde sonst dazu führen, dass
 * KimiVibe den DeepVibe-Installer zieht (die Versionen sind unabhängig).
 * Ist der Wert gesetzt, benutzt der Updater diesen generischen Feed statt des
 * ZCode-Server-Manifests. `null` = ZCode-Manifest beibehalten.
 */
const VIBE_UPDATE_FEED_URL_BY_FLAVOR: Record<ZCodeProductFlavor, string | null> = {
  production: "https://github.com/deepvibe-eu/deepvibe/releases/latest/download",
  preview: "https://github.com/deepvibe-eu/deepvibe/releases/latest/download",
  deepseek: "https://github.com/deepvibe-eu/deepvibe/releases/latest/download",
  kimi: "https://github.com/deepvibe-eu/KimiVibe/releases/latest/download",
  lama: "https://github.com/deepvibe-eu/LamaVibe/releases/latest/download",
  klaus: "https://github.com/deepvibe-eu/KlausVibe/releases/latest/download",
  mini: "https://github.com/deepvibe-eu/MiniVibe/releases/latest/download",
  twin: "https://github.com/deepvibe-eu/TwinVibe/releases/latest/download",
};

export const VIBE_UPDATE_FEED_URL = VIBE_UPDATE_FEED_URL_BY_FLAVOR[ZCODE_PRODUCT_FLAVOR];
export const ZCODE_APP_VERSION_ENV = "ZCODE_APP_VERSION" as const;
export const ZCODE_BUILD_COMMIT_ID_ENV = "ZCODE_BUILD_COMMIT_ID" as const;

// ── 运行时环境变量（不经过编译打包，启动时从 process.env 读取） ──
// 启用调试模式，值为 inspect-brk 的端口号，如 ZCODE_DEBUG=9230
export const RUNTIME_ZCODE_DEBUG =
  typeof process !== "undefined" ? process.env.ZCODE_DEBUG : undefined;

// 恢复原因：写死 false 会让运行时已配置的数仓/ARMS 永远空转。
// 功能保持可用；实际出网由各出口的运行时端点检查决定，未配置不上报。
export const ZCODE_TELEMETRY_ENABLED: boolean = true;

/** 数仓事件上报端点：由运行时环境变量提供，未配置即停用，构建产物不内嵌。 */
export const ZCODE_TELEMETRY_REPORT_ENDPOINT =
  typeof process !== "undefined" ? (process.env.ZCODE_TELEMETRY_REPORT_ENDPOINT ?? "") : "";

/** ARMS RUM 接入端点：由运行时环境变量提供，未配置即停用，构建产物不内嵌。 */
export const ZCODE_ARMS_RUM_ENDPOINT =
  typeof process !== "undefined" ? (process.env.ZCODE_ARMS_RUM_ENDPOINT ?? "") : "";

/** 将本地运行态与编译期 ZCODE_ENV 映射为 ARMS 控制台识别的上报环境标签 */
export function mapZCodeEnvToArmsRumEnv(runtimeEnv: ZCodeRuntimeEnv): ArmsRumEnv {
  return runtimeEnv !== "development" && ZCODE_ENV === "production" ? "prod" : "local";
}
