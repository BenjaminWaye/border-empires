// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import type { Tile, TileMenuView } from "../client-types.js";
import { townScreenRegions, type TownScreenInput } from "./client-hud-v2-town.js";
import { biotaFix, biotaMissingText, biotaWhereHtml, upgradeBiotaWarning } from "./client-hud-v2-town-biota-fix.js";
import type { BiotaStep } from "./client-hud-v2-town-biota-steps.js";
import { createInitialState } from "../client-state/client-state.js";
import { screen, type HudV2Deps } from "./client-hud-v2-context.js";
import { screenClick } from "./client-hud-v2-screens.js";

const grow = { id: "grow_city_to_great_city", label: "Upgrade City to Great City", cost: "80 coin + 1 FOOD slot", warning: "Will be Unruly: needs sedative biota (0 of 3)" };
const view = { title: "Vesperspire", actions: [grow], buildings: [] } as unknown as TileMenuView;
const city = {
  x: 0, y: 300, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
  town: { name: "Vesperspire", type: "MARKET", goldPerMinute: 5, isFed: true, population: 1_498_018, maxPopulation: 3_000_000, populationTier: "CITY", connectedTownCount: 0, connectedTownBonus: 0 }
} as unknown as Tile;
const left = (extra: Partial<TownScreenInput>): string => townScreenRegions({
  town: city, focus: city, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined, ...extra
}).left;
const vivarium: BiotaStep = { kind: "vivarium", researched: true, lead: true, plots: "open" };
const upgradeBiota = { target: "GREAT_CITY" as const, shortfall: { kind: "town" as const, received: 0, needed: 3 } };

// Playtest 2026-12-11: a City ready to upgrade only said "Will be Unruly: needs sedative biota (0 of 3)", with the
// upgrade as the screen's one gold button, nothing saying what to do, what biota is or where it is.
describe("HUD v2 town screen biota fix", () => {
  afterEach(() => {
    screen.id = null;
    document.body.innerHTML = "";
  });

  it("states only the simulation's figures, and none when it sent none", () => {
    expect(biotaMissingText({ missingCap: 420.4, missingGoldPerMinute: 0.5 })).toBe("420 manpower cap and 720 Coin/day");
    expect(biotaMissingText({ missingCap: 420 })).toBe("420 manpower cap");
    expect(biotaMissingText({})).toBeUndefined();
  });

  it("says whether an upgrade into Unruly gives less than now, the same, or part of the gain", () => {
    expect(upgradeBiotaWarning("CITY", "GREAT_CITY", { received: 1, needed: 1 }, { kind: "town", received: 0, needed: 3 }))
      .toBe("Will be Unruly as a Great City (0 of 3 sedative biota): less manpower and Coin than now until supplied");
    expect(upgradeBiotaWarning("CITY", "GREAT_CITY", { received: 0, needed: 1 }, { kind: "town", received: 0, needed: 3 })).toContain("no more manpower or Coin than now");
    expect(upgradeBiotaWarning("CITY", "GREAT_CITY", { received: 1, needed: 1 }, { kind: "town", received: 2, needed: 3 })).toContain("only part of a Great City's extra manpower and Coin");
  });

  // Review of #3265: manpower and Coin don't follow the same tier curve; Great City to Monumental City at 3 of 6 gains
  // manpower but loses Coin, and the warning said "only part of the gain" for both.
  it("judges manpower and Coin each on its own curve", () => {
    expect(upgradeBiotaWarning("GREAT_CITY", "METROPOLIS", { received: 3, needed: 3 }, { kind: "town", received: 3, needed: 6 }))
      .toBe("Will be Unruly as a Monumental City (3 of 6 sedative biota): less Coin than now and only part of a Monumental City's extra manpower until supplied");
  });

  it("makes the biota fix the primary button over an upgrade that would turn the town Unruly", () => {
    const html = left({ biotaSteps: [vivarium], upgradeBiota });
    expect(html).toContain('class="v2s-btn v2t-grow"');
    expect(html).toContain("Turns Unruly · 0 of 3 biota");
    expect(html).toContain('data-v2-town-build="build_vivarium">Build Vivarium</button>');
    // What biota is and where it is, before paying for the upgrade too.
    expect(html).toContain("Sedative biota (❋): a Cultivation Estate");
    expect(html).toContain("Show resources on the map");
  });

  // Review of #3265: an already-Unruly town that could upgrade showed two gold buttons.
  it("keeps Upgrade secondary when the town is already Unruly too", () => {
    const html = left({ biota: { tileKey: "0,300", received: 0, needed: 1, manpowerTier: "TOWN" }, biotaSteps: [vivarium], upgradeBiota });
    expect(html).not.toContain("v2s-btn-primary v2t-grow");
    expect(html.match(/v2s-btn-primary/g)).toHaveLength(1);
  });

  // Second review of #3265: with no one-tap fix, the upgrade into Unruly turned gold again.
  it("never makes an upgrade into Unruly the gold button, even with no one-tap fix", () => {
    const html = left({ biotaSteps: [{ ...vivarium, plots: "full" }, { kind: "search" }], upgradeBiota });
    expect(html).toContain('class="v2s-btn v2t-grow"');
    expect(html).not.toContain("v2s-btn-primary");
  });

  // Review of #3265: the fix offered a Vivarium no plot could take; an Estate going up may not cover the whole need.
  it("looks past an Estate going up, and skips a Vivarium with no plot", () => {
    expect(biotaFix([{ kind: "building", x: 5, y: 6 }, vivarium])?.label).toBe("Build Vivarium");
    expect(biotaFix([{ ...vivarium, plots: "full" }, { kind: "capture", x: 30, y: 12 }])?.label).toBe("Capture biota at (30, 12)");
    expect(biotaFix([{ ...vivarium, plots: "garrison" }, { kind: "search" }])).toBeUndefined();
  });

  it("shows where biota is: the nearest site, or the Resources lens, never a second button to the fix's tile", () => {
    expect(biotaWhereHtml([vivarium, { kind: "capture", x: 625, y: 171 }], biotaFix([vivarium]))).toContain('data-v2-biota-lens="625,171">Show biota at (625, 171)</button>');
    expect(biotaWhereHtml([{ kind: "search" }], undefined)).toContain('data-v2-biota-lens="">Show resources on the map</button>');
    const capture: BiotaStep[] = [{ kind: "capture", x: 30, y: 12 }];
    expect(biotaWhereHtml(capture, biotaFix(capture))).toBe("");
  });

  it("opens the map with the Resources lens on, centred on the nearest site", () => {
    const html = left({ biota: { tileKey: "0,300", received: 0, needed: 1, manpowerTier: "TOWN" }, biotaSteps: [{ kind: "vivarium", researched: false, lead: true }, { kind: "capture", x: 30, y: 12 }] });
    document.body.innerHTML = `<div id="hud-v2-screen">${html}</div>`;
    const state = createInitialState();
    let refreshed = 0;
    const deps = { state, actionFlow: { hideTileActionMenu: () => undefined }, renderHud: () => undefined, requestViewRefresh: () => { refreshed += 1; }, wrapX: (x: number) => x, wrapY: (y: number) => y } as unknown as HudV2Deps;
    screen.id = "town";
    expect(screenClick(deps, document.querySelector("[data-v2-biota-lens]") as Element)).toBe(true);
    expect(state.showResourceOverlay).toBe(true);
    expect(refreshed).toBeGreaterThan(0);
  });

  // Fast playtest run 15 (pt-grandparent): "City needs sedative biota" led nowhere; the way was three Manifests off.
  it("offers the first step under a growing town's need", () => {
    const html = left({ growthBiota: { kind: "town", received: 0, needed: 1 }, biotaSteps: [vivarium] });
    const fold = html.slice(html.indexOf("v2t-growth-biota"));
    expect(fold.slice(0, fold.indexOf("</details>"))).toContain("Build Vivarium</button>");
  });

  // Second review of PR 3356: a shared-sites shortfall names no town, so it says "may" and offers no fix steps.
  it("warns of a shared shortfall without fix steps", () => {
    expect(upgradeBiotaWarning("TOWN", "CITY", undefined, { kind: "shared", shortBy: 1 })).toBe("Biota short by 1 after the upgrade: a town may go Unruly");
    const html = left({ biotaSteps: [vivarium], upgradeBiota: { target: "GREAT_CITY", shortfall: { kind: "shared", shortBy: 1 } } });
    expect(html).toContain("Biota short by 1 after the upgrade");
    expect(html).not.toContain("Build Vivarium");
  });
});

