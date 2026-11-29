import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Playtest 2026-11-18: panels drawing over one another. Each was checked in a browser at 375x667 / 375x812 and
// desktop; these pin the rules that keep them apart.
const css = (file: string): string => readFileSync(new URL(`./${file}`, import.meta.url), "utf8");
const rule = (source: string, selector: string): string =>
  source.match(new RegExp(`${selector.replace(/[.#()>:-]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] ?? "";

describe("HUD v2 panel overlap", () => {
  it("stops the folded tracker a gutter short of the 44vw season pill (it ran under Victory race)", () => {
    const tracker = rule(css("client-hud-v2-compact.css"), "body.hud-v2-compact .hud-v2-tracker");
    expect(tracker).toContain("box-sizing: border-box");
    expect(tracker).toContain("max-width: calc(56vw - var(--v2c-safe-left) - var(--v2c-safe-right) - 3 * var(--v2c-gutter))");
    expect(rule(css("client-hud-v2-compact.css"), "body.hud-v2-compact .hud-v2-right")).toContain("max-width: 44vw");
  });

  it("keeps the Manifest's pinned Commission button opaque, so scrolled text can't show through it", () => {
    const disabled = rule(css("client-hud-v2-compact-screens.css"), "  body.hud-v2-compact .v2m-detail > .v2s-btn:disabled");
    expect(disabled).toContain("opacity: 1");
    expect(disabled).toMatch(/background: rgb\(/);
  });

  // First-15 playtest round 3 (pt-oldphone): with the blur off on phones, Manifest, Towns and Modules read see-through.
  it("makes screens and hosted panels solid on a phone, where the backdrop blur is off", () => {
    const compact = css("client-hud-v2-compact.css");
    expect(rule(compact, "body.hud-v2-compact.hud-v2-screen-manifest .v2s-backdrop")).toContain("background: rgb(9, 8, 6)");
    expect(rule(compact, "body.hud-v2-compact #side-panel")).toMatch(/backdrop-filter: none; background: linear-gradient\(145deg, rgb\(/);
    expect(rule(css("client-hud-v2-compact-screens.css"), "body.hud-v2-compact.hud-v2-screen-afc #side-panel")).toContain("background: rgb(15, 13, 10)");
  });

  it("draws a near-solid backdrop behind the screen headers, so map labels don't read through Diplomacy's title", () => {
    expect(rule(css("client-hud-v2-screens.css"), ".v2s-backdrop")).toContain("rgba(9, 8, 6, 0.95) 200px");
  });

  it("hides the map's Build sidebar under the town, frame and battle screens", () => {
    const screens = css("client-hud-v2-screens.css");
    for (const id of ["frame", "town", "battle"]) expect(screens).toContain(`body.hud-v2-screen-${id} .hud-v2-build-side,`);
  });

  // Playtest 2026-11-28: Chronicle's "Show" opened the tile sheet on top of the Chronicle sheet on a phone.
  // Any tile sheet (Show, an agenda row, a map tap): no JS flag that could outlive the sheet it was set for.
  it("hides the phone Chronicle sheet while any tile sheet is up, keeping its scroll", () => {
    const peek = css("client-hud-v2-compact-screens.css").match(
      /body\.hud-v2-compact\.hud-v2-screen-chronicle:has\(#hud-v2-tile:not\(\[hidden\]\)\) \.v2c-drawer \{([^}]*)\}/
    )?.[1] ?? "";
    expect(peek).toMatch(/visibility:\s*hidden/);
    expect(peek).toMatch(/pointer-events:\s*none/);
    expect(peek).not.toMatch(/display:\s*none/);
  });

  it("swaps the phone Chronicle for the Show bar, which gives way to a tile sheet and clears the safe areas", () => {
    const compact = css("client-hud-v2-compact-screens.css");
    expect(compact).toMatch(/body\.hud-v2-compact\.hud-v2-screen-chronicle-showing \.v2c-drawer \{ visibility: hidden; pointer-events: none; \}/);
    const bar = rule(compact, "body.hud-v2-compact.hud-v2-screen-chronicle-showing .v2c-showing");
    expect(bar).toContain("bottom: var(--v2c-bottom)");
    expect(bar).toContain("var(--v2c-safe-left)");
    expect(bar).toContain("var(--v2c-safe-right)");
    expect(compact).toMatch(/hud-v2-screen-chronicle-showing:has\(#hud-v2-tile:not\(\[hidden\]\)\) \.v2c-showing \{ display: none; \}/);
    expect(rule(css("client-hud-v2-screens.css"), "\n.v2c-showing")).toContain("display: none");
  });

  it("keeps the phone Chronicle's rival filters to one sideways-scrolling row", () => {
    expect(rule(css("client-hud-v2-compact-screens.css"), "body.hud-v2-compact .v2c-filters")).toMatch(/flex-wrap: nowrap;\s*overflow-x: auto/);
  });

  it("pins the Chronicle's rival filters to the top of its scrolling list on an opaque strip", () => {
    const filters = rule(css("client-hud-v2-screens.css"), "\n.v2c-filters");
    expect(filters).toContain("position: sticky");
    expect(filters).toContain("background: rgb(15, 13, 10)");
  });
});
