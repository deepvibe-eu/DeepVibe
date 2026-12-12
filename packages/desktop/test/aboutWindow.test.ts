import assert from "node:assert/strict";
import test from "node:test";
import { createCustomAboutDialogHtml } from "../src/main/aboutWindow.js";

test("about dialog is centered and drops the legacy Z logo", () => {
  const html = createCustomAboutDialogHtml({
    applicationName: "TwinVibe",
    appVersion: "0.1.0",
    copyright: "© 2026 TwinVibe.",
    optimizationLine: "",
    versionLabel: "Version",
    okButtonLabel: "OK",
  });
  assert.ok(html.includes("TwinVibe"));
  assert.ok(html.includes("text-align: center"));
  assert.ok(html.includes("app-name"));
  assert.ok(!html.includes("<svg"));
  assert.ok(!html.includes("app-icon"));
});
