import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// UI review 2026-11-28: on a 1440×900 desktop the centred settings panel started at 90px, under the nav bubbles
// (which end at 134px), hiding its "Settings" title; AFC recovery statuses (a body-level layer) covered the list.
describe("settings panel placement", () => {
  const css = readFileSync(new URL("./client-hud-v2.css", import.meta.url), "utf8");
  const rule = css.match(/body\.hud-v2:not\(\.hud-v2-compact\) #side-panel\.settings-panel-active \{([^}]*)\}/)?.[1] ?? "";

  it("keeps the desktop settings panel's top below the nav stack", () => {
    const floor = Number(rule.match(/top:\s*max\((\d+)px/)?.[1]);
    expect(floor).toBeGreaterThanOrEqual(134);
    expect(rule).toMatch(/transform:\s*translateX\(-50%\)/);
  });

  it("fits the panel below the nav with a minimum height", () => {
    expect(rule).toMatch(/height:\s*max\(\d+px, min\([^;]*100dvh - \d+px\)\)/);
  });

  it("hides every AFC recovery status while settings is open", () => {
    expect(css).toMatch(/body\.hud-v2:has\(#side-panel\.settings-panel-active\) \.afc-recovery-status \{ display: none; \}/);
  });
});
