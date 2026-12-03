import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// UI review 2026-12-03: the AFC screen showed two titles ("AFC Upgrades" in the screen header, an "AFC upgrades"
// eyebrow in the hosted panel) and two ways out (Map / Esc and the panel's own Close).
describe("AFC screen chrome", () => {
  it("hides the hosted panel's duplicate eyebrow and Close inside the AFC screen", () => {
    const css = readFileSync(new URL("./client-hud-v2-screens.css", import.meta.url), "utf8");
    expect(css).toMatch(/body\.hud-v2-screen-afc #side-panel\.afc-upgrades-panel #panel-close,\s*body\.hud-v2-screen-afc #side-panel\.afc-upgrades-panel \.afc-upgrade-eyebrow \{ display: none; \}/);
  });
});
