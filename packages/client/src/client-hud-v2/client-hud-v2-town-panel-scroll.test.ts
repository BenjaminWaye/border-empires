// Playtest 2026-11-26: a big town's panel (stats, focus card, bonuses) was taller than a laptop screen and could
// not be scrolled, so its lower sections were cut off. happy-dom does not resolve the cascade, so guard the rules.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Tile, TileActionDef, TileMenuView } from "../client-types.js";
import { townScreenRegions } from "./client-hud-v2-town.js";

const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const css = read("./client-hud-v2-town-battle.css");
const compact = read("./client-hud-v2-compact-screens.css");
const focusCss = read("./client-hud-v2-town-focus.css");
const tile = {
  x: 5, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
  town: { name: "Halveth", type: "MARKET", population: 133_000, populationTier: "TOWN", populationGrowthPerMinute: 12, nextPopulationTierUpgrade: { targetTier: "CITY", requiredPopulation: 100_000, available: true } }
} as unknown as Tile;
const grow = { id: "grow_town_to_city", label: "Upgrade Town to City", cost: "40 coin + 1 FOOD slot" } as TileActionDef;
const view: TileMenuView = { title: "Halveth", subtitle: "", tabs: ["actions"], overviewLines: [], actions: [grow], buildings: [], crystal: [] } as unknown as TileMenuView;
const readyInput = { town: tile, focus: tile, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined };
const rule = (selector: string, sheet = css): string => {
  const match = [...sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, sel]) => sel!.trim() === selector);
  return match?.[2] ?? "";
};

describe("town panel scrolling", () => {
  it("scrolls the whole left panel and keeps its sections at full height", () => {
    expect(rule(".v2t-left")).toMatch(/overflow-y:\s*auto/);
    expect(rule(".v2t-left > *")).toMatch(/flex-shrink:\s*0/);
  });

  it("keeps the Grow button in view at the panel's foot while scrolling", () => {
    expect(rule(".v2t-grow-wrap")).toMatch(/position:\s*sticky/);
  });

  // Review of #3028: on phones both the Grow foot and a previewed focus's Confirm pinned to the panel's foot and overlapped.
  it("does not pin the Grow button on phones, where a previewed focus pins its Confirm", () => {
    expect(rule("body.hud-v2-compact .v2t-grow-wrap", compact)).toMatch(/position:\s*static/);
  });

  // Playtests 2026-12-04/05: on phones "City ready" showed with no Upgrade button in sight, three sessions running;
  // it sat at the foot of the 34dvh town panel, under the stats, focus card and bonuses.
  const orderOf = (decls: string): number | undefined => {
    const m = /order:\s*(-?\d+)/.exec(decls);
    return m ? Number(m[1]) : undefined;
  };
  it("renders Upgrade straight after the growth block, so reading and tab order reach it next", () => {
    const left = townScreenRegions(readyInput).left;
    const growth = left.indexOf('class="v2t-growth"');
    const wrap = left.indexOf('class="v2t-grow-wrap"');
    expect(left).toContain("Upgrade Town to City");
    expect(growth).toBeGreaterThan(-1);
    expect(wrap).toBeGreaterThan(growth);
    // Nothing of the panel between them: the next section starts after the button.
    for (const next of ['class="v2t-stats"', 'class="v2t-h"']) expect(left.indexOf(next)).toBeGreaterThan(wrap);
  });

  it("keeps Upgrade pinned at the panel's foot on desktop", () => {
    expect(orderOf(rule(".v2t-grow-wrap"))).toBeGreaterThan(0);
  });

  it("shows Upgrade as one row right under the growth bar on phones", () => {
    const growthOrder = orderOf(rule("body.hud-v2-compact .v2t-growth", focusCss));
    expect(growthOrder).toBeDefined();
    const wrap = rule("body.hud-v2-compact .v2t-grow-wrap", compact);
    expect(orderOf(wrap)).toBe(growthOrder);
    expect(wrap).toMatch(/display:\s*flex/);
    expect(wrap).toMatch(/margin-top:\s*0/);
    // The flex row outranks the base ":empty" hide, so a town with nothing to grow needs its own.
    expect(rule("body.hud-v2-compact .v2t-grow-wrap:empty", compact)).toMatch(/display:\s*none/);
    // Ahead of the focus card, and no other panel section shares the growth block's order.
    expect(orderOf(rule("body.hud-v2-compact .v2tf", focusCss))).toBeGreaterThan(growthOrder!);
    const shared = [...`${compact}${focusCss}`.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter(([, sel, decls]) => sel!.includes(".v2t-") && orderOf(decls!) === growthOrder)
      .map(([, sel]) => sel!.trim());
    expect(shared.sort()).toEqual(["body.hud-v2-compact .v2t-grow-wrap", "body.hud-v2-compact .v2t-growth"]);
  });

  // Playtest Run 7: phones hid the cost whenever a reason showed, so the FOOD slot an upgrade takes was never seen.
  it("keeps a blocked upgrade's cost visible on phones, with the reason on its own line", () => {
    expect(compact).not.toMatch(/\.v2t-grow-cost\s*\{\s*display:\s*none/);
    expect(rule("body.hud-v2-compact .v2t-grow-wrap:has(.v2t-grow-why)", compact)).toMatch(/flex-wrap:\s*wrap/);
    expect(rule("body.hud-v2-compact .v2t-grow-wrap .v2t-grow-why", compact)).toMatch(/flex-basis:\s*100%/);
  });
});
