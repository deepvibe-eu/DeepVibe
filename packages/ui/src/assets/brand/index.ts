import deepvibeLogoUrl from "./deepvibe-logo.png";
import deepseekWhaleBlackUrl from "./deepseek-whale-black.png";
import deepseekWhaleWhiteUrl from "./deepseek-whale-white.png";
import moonshotBlackUrl from "../moonshot_black.png";
import moonshotWhiteUrl from "../moonshot_white.png";
import ollamaUrl from "../Ollama.png";
import claudeUrl from "../Claude.png";
import claudeMarkUrl from "../Claude-mark.png";
import miniMaxUrl from "../MiniMax.png";
import twinLogoUrl from "./twin-logo.png";
import twinButtonUrl from "./twin-button.png";
import miniMaxSplashUrl from "../MiniMax-splash.png";
import { ZCODE_PRODUCT_FLAVOR } from "@zcode/shared";

export const APP_LOGO_URL = (() => {
  switch (ZCODE_PRODUCT_FLAVOR) {
    case "kimi":
      return moonshotWhiteUrl;
    case "lama":
      return ollamaUrl;
    case "klaus":
      return claudeMarkUrl;
    case "mini":
      return miniMaxUrl;
    case "twin":
      return twinButtonUrl;
    case "production":
    case "preview":
    case "deepseek":
    default:
      return deepvibeLogoUrl;
  }
})();

export const ABOUT_MARK_URL = (() => {
  switch (ZCODE_PRODUCT_FLAVOR) {
    case "kimi":
      return moonshotWhiteUrl;
    case "lama":
      return ollamaUrl;
    case "klaus":
      return claudeUrl;
    case "mini":
      return miniMaxUrl;
    case "twin":
      return twinLogoUrl;
    case "production":
    case "preview":
    case "deepseek":
    default:
      return deepseekWhaleWhiteUrl;
  }
})();

export const STARTUP_MARK_URL = (() => {
  switch (ZCODE_PRODUCT_FLAVOR) {
    case "kimi":
      return moonshotWhiteUrl;
    case "lama":
      return ollamaUrl;
    case "klaus":
      return claudeMarkUrl;
    case "mini":
      return miniMaxSplashUrl;
    case "twin":
      return twinLogoUrl;
    case "production":
    case "preview":
    case "deepseek":
    default:
      return deepseekWhaleWhiteUrl;
  }
})();

/** Wasserzeichen im leeren Chat: dunkle Marke auf hell, helle Marke auf dunkel. */
export const EMPTY_STATE_MARK_LIGHT_URL =
  ZCODE_PRODUCT_FLAVOR === "kimi"
    ? moonshotBlackUrl
    : ZCODE_PRODUCT_FLAVOR === "lama"
      ? ollamaUrl
      : ZCODE_PRODUCT_FLAVOR === "klaus"
        ? claudeUrl
        : ZCODE_PRODUCT_FLAVOR === "mini"
          ? miniMaxSplashUrl
          : ZCODE_PRODUCT_FLAVOR === "twin"
            ? twinLogoUrl
            : deepseekWhaleBlackUrl;
export const EMPTY_STATE_MARK_DARK_URL =
  ZCODE_PRODUCT_FLAVOR === "kimi"
    ? moonshotWhiteUrl
    : ZCODE_PRODUCT_FLAVOR === "lama"
      ? ollamaUrl
      : ZCODE_PRODUCT_FLAVOR === "klaus"
        ? claudeUrl
        : ZCODE_PRODUCT_FLAVOR === "mini"
          ? miniMaxSplashUrl
          : ZCODE_PRODUCT_FLAVOR === "twin"
            ? twinLogoUrl
            : deepseekWhaleWhiteUrl;
