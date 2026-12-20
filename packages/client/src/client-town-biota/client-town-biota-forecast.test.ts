// Playtest Run 6 (day 6): a City upgraded to Great City turned Unruly because it lacked sedative biota, and nothing
// said so before the coin was paid. The upgrade offer now warns when the next tier would be short.
import { describe, expect, it } from "vitest";
import type { BiotaTownStatus } from "@border-empires/sim-protocol";
import { menuActionsForSingleTile } from "../client-tile-action-logic/client-tile-action-logic.js";
import { createInitialState } from "../client-state/client-state.js";
import { tileActionButtonHtml } from "../client-tile-menu-html.js";
import { townScreenRegions } from "../client-hud-v2/client-hud-v2-town.js";
import type { Tile, TileMenuView } from "../client-types.js";
import { nextTierBiotaShortfall, nextTierUnrulyWarning } from "./client-town-biota-forecast.js";

const city = (key: string, received = 1, local?: number): BiotaTownStatus =>
  ({ tileKey: key, received, needed: 1, manpowerTier: received >= 1 ? "CITY" : "TOWN", ...(local ? { local } : {}) });

describe("nextTierBiotaShortfall", () => {
  it("is short when one site (2 slots) must cover a Great City's 3", () => {
    expect(nextTierBiotaShortfall("1,1", "GREAT_CITY", [city("1,1")], 1)).toEqual({ kind: "town", received: 2, needed: 3 });
  });

  it("is fully supplied with two sites", () => {
    expect(nextTierBiotaShortfall("1,1", "GREAT_CITY", [city("1,1")], 2)).toBeUndefined();
  });

  it("gets nothing when it is already unruly with no sites", () => {
    expect(nextTierBiotaShortfall("1,1", "GREAT_CITY", [city("1,1", 0)], 0)).toEqual({ kind: "town", received: 0, needed: 3 });
  });

  it("counts the slots towns held longer take first", () => {
    const older: BiotaTownStatus = { tileKey: "9,9", received: 3, needed: 3, manpowerTier: "GREAT_CITY" };
    expect(nextTierBiotaShortfall("1,1", "GREAT_CITY", [older, city("1,1")], 3)).toBeUndefined();
    expect(nextTierBiotaShortfall("1,1", "GREAT_CITY", [older, city("1,1")], 2)).toEqual({ kind: "town", received: 1, needed: 3 });
  });

  it("says nothing when the town's Vivaria cover its whole need (there may be more of them)", () => {
    expect(nextTierBiotaShortfall("1,1", "GREAT_CITY", [city("1,1", 1, 1)], 0)).toBeUndefined();
  });

  it("says nothing for a town the client has no biota record for", () => {
    expect(nextTierBiotaShortfall("1,1", "CITY", [], 0)).toBeUndefined();
    expect(nextTierBiotaShortfall("1,1", "GREAT_CITY", undefined, 0)).toBeUndefined();
  });

  it("words the warning tersely", () => {
    expect(nextTierUnrulyWarning({ kind: "town", received: 2, needed: 3 })).toBe("Will be Unruly: needs sedative biota (2 of 3)");
    expect(nextTierUnrulyWarning({ kind: "shared", shortBy: 1 })).toBe("Biota short by 1: a town may go Unruly");
    expect(nextTierUnrulyWarning(undefined)).toBeUndefined();
  });
});

const deps = {
  keyFor: (x: number, y: number) => `${x},${y}`,
  parseKey: (k: string) => { const [x, y] = k.split(",").map(Number); return { x, y }; },
  wrapX: (x: number) => x, wrapY: (y: number) => y, terrainAt: () => "LAND" as const, chebyshevDistanceClient: () => 0,
  isTileOwnedByAlly: () => false, hostileObservatoryProtectingTile: () => undefined, abilityCooldownRemainingMs: () => 0,
  formatCooldownShort: () => "", pushFeed: () => undefined, hideTileActionMenu: () => undefined, selectedTile: () => undefined,
  renderHud: () => undefined, requireAuthedSession: () => true, ws: { readyState: 1, send: () => undefined },
  attackPreviewDetailForTarget: () => undefined, attackPreviewPendingForTarget: () => false, attackPreviewManpowerCostForTarget: () => undefined,
  pickOriginForTarget: () => undefined, buildDetailTextForAction: () => undefined,
  developmentSlotSummary: () => ({ used: 0, limit: 3, available: 3, busy: 0 }), developmentSlotReason: () => "",
  structureGoldCost: () => 0, structureCostText: () => "", supportedOwnedTownsForTile: () => [], supportedOwnedDocksForTile: () => [],
  townHasSupportStructure: () => false, activeTruceWithPlayer: () => undefined, pendingTruceWithPlayer: () => undefined, ownerSpawnShieldActive: () => false
} as const;

const cityTile: Tile = {
  x: 12, y: 8, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED",
  town: {
    name: "Asterford", type: "MARKET", baseGoldPerMinute: 2, supportCurrent: 5, supportMax: 5, goldPerMinute: 3, cap: 100, isFed: true,
    population: 1_000_000, maxPopulation: 10_000_000, populationGrowthPerMinute: 12, populationTier: "CITY", connectedTownCount: 0,
    connectedTownBonus: 0, hasManufactory: false, manufactoryActive: false, hasIncubationEngine: false, incubationEngineActive: false,
    nextPopulationTierUpgrade: { targetTier: "GREAT_CITY", requiredPopulation: 1_000_000, goldCost: 80, available: true }
  }
};

const upgradeFor = (biotaSites: number) => {
  const state = createInitialState();
  state.me = "me";
  state.gold = 100;
  state.resourceSlots.supply.FOOD = 2;
  state.manpowerBreakdown.biotaTowns = [city("12,8")];
  state.resourceSlots.bonusSupply = { supply: { LUXURY_BIOTA: biotaSites, PRECURSOR_SALVAGE: 0 }, used: { LUXURY_BIOTA: biotaSites, PRECURSOR_SALVAGE: 0 } };
  return menuActionsForSingleTile(state, cityTile, deps as never).find((entry) => entry.id === "grow_city_to_great_city");
};

const WARNING = "Will be Unruly: needs sedative biota (2 of 3)";

describe("Great City upgrade offer", () => {
  it("warns on the tile menu button when the Great City would be short of biota", () => {
    const action = upgradeFor(1);
    expect(action?.warning).toBe(WARNING);
    expect(tileActionButtonHtml(action!)).toContain(WARNING);
  });

  it("warns on the HUD v2 town screen's Upgrade button", () => {
    const action = upgradeFor(1)!;
    const view = { title: "Asterford", subtitle: "", tabs: ["actions"], overviewLines: [], actions: [action], buildings: [], crystal: [] } as unknown as TileMenuView;
    const left = townScreenRegions({ town: cityTile, focus: cityTile, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined }).left;
    expect(left).toContain(`<span class="v2t-grow-warn">${WARNING}</span>`);
  });

  it("does not warn when the biota covers the Great City", () => {
    const action = upgradeFor(2)!;
    expect(action.warning).toBeUndefined();
    expect(tileActionButtonHtml(action)).not.toContain("Will be Unruly");
    const view = { title: "Asterford", subtitle: "", tabs: ["actions"], overviewLines: [], actions: [action], buildings: [], crystal: [] } as unknown as TileMenuView;
    expect(townScreenRegions({ town: cityTile, focus: cityTile, townView: view, focusView: view, townIndex: 0, townCount: 1, buildSelection: undefined, category: undefined }).left).not.toContain("Will be Unruly");
  });
});
