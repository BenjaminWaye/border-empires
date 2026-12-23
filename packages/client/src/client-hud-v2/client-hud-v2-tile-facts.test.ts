import { describe, expect, it } from "vitest";
import type { Tile, TileMenuView } from "../client-types.js";
import { actionBarHtml, hasDetails } from "./client-hud-v2-action-bar.js";
import { builtStructureFacts, tileFactsFor, townGrowth, wonderName, type TileFact } from "./client-hud-v2-tile-facts.js";

const tile = (patch: Partial<Tile>): Tile => ({ x: 3, y: 4, terrain: "LAND", ...patch }) as Tile;
const noView: Pick<TileMenuView, "combatBreakdown" | "overviewLines"> = { overviewLines: [] };
const labels = (facts: TileFact[]): string[] => facts.map((f) => f.label);

describe("tile fact strip", () => {
  it("says what your building is, whether it runs, what it gives and costs", () => {
    const facts = tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } }), noView, "me");
    expect(facts[0]).toEqual({ label: "Building", value: "Manufactory" });
    expect(facts[1]).toEqual({ label: "State", value: "Active", tone: "good" });
    expect(labels(facts)).toContain("Gives");
    expect(labels(facts)).toContain("Upkeep");
  });

  it("flags a building shut down by upkeep and hides upkeep on someone else's", () => {
    const off = tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "inactive", inactiveReason: "upkeep" } }), noView, "me");
    expect(off[1]).toEqual({ label: "State", value: "Off · no upkeep", tone: "warn" });
    const theirs = tileFactsFor(tile({ ownerId: "them", ownershipState: "SETTLED", economicStructure: { ownerId: "them", type: "MANUFACTORY", status: "active" } }), noView, "me");
    expect(labels(theirs)).not.toContain("Upkeep");
  });

  // Regression: a fort shares its tile with any building; the town screen's "Built here" card showed only
  // the building, so a fort just placed on a Manufactory plot was invisible there.
  it("describes both the fort and the building on a shared tile", () => {
    const shared = tile({ ownerId: "me", ownershipState: "SETTLED", economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" }, fort: { ownerId: "me", variant: "FORT", status: "active" } });
    const names = builtStructureFacts(shared, true).filter((f) => f.label === "Building").map((f) => f.value);
    expect(names).toEqual(["Manufactory", "Fort"]);
  });

  it("gives a dock's coin and links", () => {
    const facts = tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", dockId: "d1", dock: { baseGoldPerMinute: 0.5, goldPerMinute: 1, connectedDockCount: 0 } }), noView, "me");
    expect(facts).toEqual([{ label: "Dock", value: "1440.0/day" }, { label: "Linked", value: "None", tone: "warn" }]);
  });

  it("gives a town's tier, coin and food", () => {
    const town = { populationTier: "TOWN", isFed: false, foodSlotDemand: 2 } as NonNullable<Tile["town"]>;
    const facts = tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", town, yieldRate: { goldPerMinute: 0.01 } }), noView, "me");
    expect(labels(facts)).toEqual(["Town", "Coin", "Food", "Fix"]);
    expect(facts[1]?.value).toBe("14.4/day");
    // Playtest 2026-11-27: an unfed town of yours says what it needs and how to fix it.
    expect(facts[2]).toEqual({ label: "Food", value: "Unfed · needs 2 food", tone: "warn" });
    expect(facts[3]).toEqual({ label: "Fix", value: "build Farm Plot / garrison grain or fish", tone: "warn" });
    // A rival's town stays a bare state.
    const rival = tileFactsFor(tile({ ownerId: "rival", ownershipState: "SETTLED", town }), noView, "me");
    expect(rival.find((f) => f.label === "Food")).toEqual({ label: "Food", value: "Unfed", tone: "warn" });
  });

  it("gives the odds and the muster an enemy fort demands", () => {
    const view = {
      combatBreakdown: { winChance: 0.42 } as TileMenuView["combatBreakdown"],
      overviewLines: [{ html: "Capturing requires 120 mustered manpower." }]
    };
    const facts = tileFactsFor(tile({ ownerId: "them", ownershipState: "SETTLED", fort: { ownerId: "them", status: "active" } }), view, "me");
    expect(facts).toContainEqual({ label: "Odds", value: "42%", tone: "warn" });
    expect(facts).toContainEqual({ label: "Needs", value: "120 manpower" });
  });

  // Regression: a Deepwater wonder tile showed only "Sand" with no sign it was a wonder.
  it("names a natural wonder and says what it gives", () => {
    const t = tile({ terrain: "LAND", ownerId: "me", ownershipState: "FRONTIER", naturalWonder: { type: "DEEPWATER_ENGINE" } });
    expect(wonderName(t)).toBe("Deepwater Engine");
    const facts = tileFactsFor(t, noView, "me");
    expect(facts.slice(0, 3)).toEqual([
      { label: "Wonder", value: "Deepwater Engine" },
      { label: "State", value: "Garrison to activate" },
      { label: "Gives", value: "dock coin income doubled; dock-launched attacks +15% ATK" }
    ]);
  });

  it("names a relic and keeps its benefit short", () => {
    const t = tile({ ownerId: "me", ownershipState: "SETTLED", naturalWonder: { type: "DEEPWATER_ENGINE", relicVersion: 1 } });
    expect(wonderName(t)).toBe("Antimatter Drive Works");
    expect(tileFactsFor(t, noView, "me")).toContainEqual({ label: "Gives", value: "Dock income ×2" });
  });

  // Regression: an un-garrisoned Field Generator listed "+50% defense…" before it was activated.
  it("hides what a relic gives until it is garrisoned", () => {
    const frontier = tile({ ownerId: "me", ownershipState: "FRONTIER", naturalWonder: { type: "BASTION_FRAME", relicVersion: 1 } });
    const facts = tileFactsFor(frontier, noView, "me");
    expect(facts).toContainEqual({ label: "State", value: "Garrison to activate" });
    expect(labels(facts)).not.toContain("Gives");
    expect(labels(tileFactsFor({ ...frontier, ownershipState: "SETTLED" }, noView, "me"))).toContain("Gives");
  });

  // Regression: your town showed no growth rate.
  it("gives your town's growth rate, or that it is paused", () => {
    const growing = { populationTier: "TOWN", population: 20_000, isFed: true, populationGrowthPerMinute: 12.5 } as NonNullable<Tile["town"]>;
    expect(tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", town: growing }), noView, "me")).toContainEqual({ label: "Growth", value: "+12.5/m" });
    expect(townGrowth(growing, 0)?.eta).toMatch(/^City in ~/);
    const unfed = { ...growing, isFed: false };
    expect(townGrowth(unfed, 0)?.paused).toBe(true);
    expect(townGrowth({ ...growing, growthEndedByWorldbreaker: true }, 0)).toMatchObject({ rate: "Ended", paused: true });
    expect(townGrowth({ ...growing, populationGrowthPerMinute: undefined } as unknown as NonNullable<Tile["town"]>, 0)).toBeUndefined();
  });

  it("caps the strip at four facts", () => {
    const town = { populationTier: "CITY", isFed: true } as NonNullable<Tile["town"]>;
    const facts = tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", town, economicStructure: { ownerId: "me", type: "MANUFACTORY", status: "active" } }), noView, "me");
    expect(facts.length).toBeLessThanOrEqual(4);
  });
});

describe("tile details", () => {
  const view = (overviewLines: TileMenuView["overviewLines"]): TileMenuView =>
    ({ title: "Dock (3, 4)", subtitle: "", tabs: [], overviewLines, actions: [], buildings: [], crystal: [] }) as TileMenuView;

  it("opens the full overview with wired structure links and strips unwired legacy actions", () => {
    const v = view([{ html: "Upkeep", kind: "section" }, { html: 'Fort: <button data-structure-info="FORT">Fort</button> 1 FOOD slot' }, { html: '<button data-unused-action="old">Old action</button>' }]);
    expect(hasDetails(v)).toBe(true);
    expect(actionBarHtml(v)).toContain('data-hud-v2-panel="details"');
    expect(actionBarHtml(v)).not.toContain("hud-v2-details");
    const open = actionBarHtml(v, "details");
    expect(open).toContain("hud-v2-details");
    expect(open).toContain('Fort: <button data-structure-info="FORT">Fort</button> 1 FOOD slot');
    expect(open).not.toContain("data-unused-action");
    expect(open).toContain("Old action");
  });

  it("offers no Details while the overview is still loading", () => {
    expect(hasDetails(view([{ html: "<span>Loading</span>", kind: "loading" }]))).toBe(false);
  });
});

// Playtest 2026-11-18: a town read "Coin 0.0/day" beside "Food Fed" with nothing saying why.
describe("a town earning no coin says why", () => {
  const town = (patch: Partial<NonNullable<Tile["town"]>>): NonNullable<Tile["town"]> =>
    ({ populationTier: "TOWN", isFed: true, supportCurrent: 4, supportMax: 4, goldPerMinute: 0, ...patch }) as NonNullable<Tile["town"]>;
  const coin = (patch: Partial<Tile>): TileFact | undefined =>
    tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", ...patch }), noView, "me").find((f) => f.label === "Coin");

  it("names ungarrisoned plots, unfed and sabotage", () => {
    expect(coin({ town: town({ supportCurrent: 0 }) })).toEqual({ label: "Coin", value: "0.0/day · 0/4 plots garrisoned", tone: "warn" });
    // Unfed is said once, on the Food row (review of #2846: "Coin 0.0/day · Unfed" then "Food Unfed").
    expect(coin({ town: town({ isFed: false }) })).toEqual({ label: "Coin", value: "0.0/day", tone: "warn" });
    const unfedFacts = tileFactsFor(tile({ ownerId: "me", ownershipState: "SETTLED", town: town({ isFed: false, foodSlotDemand: 1 }) }), noView, "me");
    expect(unfedFacts.filter((f) => f.value.includes("Unfed"))).toEqual([{ label: "Food", value: "Unfed · needs 1 food", tone: "warn" }]);
    expect(coin({ town: town({ goldPerMinute: 0.01 }), sabotage: { endsAt: Date.now() + 60_000, ownerId: "rival", outputMultiplier: 0 } })?.value).toBe("0.0/day · Sabotaged");
  });

  it("adds nothing to a town that earns", () => {
    expect(coin({ town: town({ goldPerMinute: 0.01 }) })).toEqual({ label: "Coin", value: "14.4/day" });
  });
});
