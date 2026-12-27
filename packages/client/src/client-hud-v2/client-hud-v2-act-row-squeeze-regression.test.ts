import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Review of PR #2942: a tile's main action beside the fixed-width Aether and Details buttons was squeezed to a
// sliver with no label ("EXPA…", or a blank gold box on docks). The row must give it its own full-width line.
describe("HUD v2 action row: main action beside Aether and Details", () => {
  const css = readFileSync(new URL("./client-hud-v2.css", import.meta.url), "utf8");

  it("wraps the row and gives the main action a full line", () => {
    expect(css).toContain(".hud-v2-act-row:has(> .hud-v2-act-primary):has(> .hud-v2-act-aether):has(> .hud-v2-act-details) { flex-wrap: wrap; }");
    expect(css).toContain(".hud-v2-act-row:has(> .hud-v2-act-aether):has(> .hud-v2-act-details) > .hud-v2-act-primary { flex: 1 0 100%; }");
  });
  // Playtest 2026-12-27: a flag tile's Flag, beacon and "Relay Beacon toward here" were 26px blank slivers.
  it("wraps a flag tile's row and keeps each action wide enough to read", () => {
    expect(css).toContain(".hud-v2-act-row:has(> .hud-v2-act-flag) { flex-wrap: wrap; }");
    expect(css).toContain(".hud-v2-act-row:has(> .hud-v2-act-flag) > .hud-v2-act:not(.hud-v2-act-build, .hud-v2-act-aether, .hud-v2-act-details) { min-width: 100px; }");
  });

  // Attacker playtest 2026-12-27: at 1024 wide a flag tile's five buttons shared one line, and the first two were 28px.
  it("wraps the row before a button gets too narrow to read", () => {
    const rules = [...css.matchAll(/^\.hud-v2-act-row \{([^}]*)\}/gm)].map((m) => m[1]);
    expect(rules.at(-1)).toContain("flex-wrap: wrap");
    expect(css).toMatch(/^\.hud-v2-act \{[^}]*flex: 1 1 100px/m);
    // Not a third line either: that pushed the panel's title up under the top bar.
    expect(css).toMatch(/^\.hud-v2-tile \{[^}]*calc\(100vw - 616px\)/m);
    expect(css).toMatch(/^\.hud-v2-pop \{[^}]*max-height: clamp\(160px, calc\(100vh - 560px\), 260px\)/m);
    expect(css).toMatch(/^\.hud-v2-act-primary \{[^}]*flex: 1\.6 1 100px/m);
  });
});
