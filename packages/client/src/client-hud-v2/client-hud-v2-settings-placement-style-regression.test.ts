import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// UI review 2026-11-28: on a 1440×900 desktop the centred settings panel started at 90px, under the nav bubbles
// (which end at 134px), hiding its "Settings" title; on phones the AFC offline launcher covered the settings list.
describe("settings panel placement", () => {
  const css = readFileSync(new URL("./client-hud-v2.css", import.meta.url), "utf8");

  it("starts the desktop settings panel below the nav stack", () => {
    const rule = css.match(/body\.hud-v2:not\(\.hud-v2-compact\) #side-panel\.settings-panel-active \{([^}]*)\}/)?.[1] ?? "";
    const top = Number(rule.match(/top:\s*(\d+)px/)?.[1]);
    expect(top).toBeGreaterThanOrEqual(134);
    expect(rule).toMatch(/height:\s*min\([^;]*100dvh - \d+px\)/);
  });

  it("hides the AFC offline launcher while settings is open", () => {
    expect(css).toMatch(/body\.hud-v2:has\(#side-panel\.settings-panel-active\) \.afc-recovery-status-minimized \{ display: none; \}/);
  });
});
