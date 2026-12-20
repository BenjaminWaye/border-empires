import { describe, expect, it } from "vitest";
import { buildTownSummary } from "./live-town-summary.js";
import { keyFor } from "./snapshot-tile-cache.js";

type FixtureTile = Record<string, unknown> & { x: number; y: number };

const townTile = (ownerId: string): FixtureTile => ({
  x: 10,
  y: 10,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  townType: "MARKET",
  townPopulationTier: "TOWN",
  townJson: JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 150_000, maxPopulation: 1_000_000 })
});

const censusHall = (ownerId: string): FixtureTile => ({
  x: 11,
  y: 10,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  economicStructureJson: JSON.stringify({ type: "CENSUS_HALL", status: "active", ownerId })
});

// Playtest Run 7: the UPGRADE_TOWN_TIER handler charged 25% less with a
// Census Hall, but the town summary quoted the full price.
describe("buildTownSummary — Census Hall tier-upgrade quote", () => {
  it("quotes the discounted coin cost when a Census Hall supports the town", () => {
    const town = townTile("p1");
    const tilesByKey = new Map([town, censusHall("p1")].map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.nextPopulationTierUpgrade?.goldCost).toBe(30);
  });

  it("quotes the full price without one", () => {
    const town = townTile("p1");
    const tilesByKey = new Map([town].map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.nextPopulationTierUpgrade?.goldCost).toBe(40);
  });

  // Review of PR 3356: the economy snapshot drops the quote, so it must not pay the ring scan for it.
  it("leaves the quote out when the caller drops it", () => {
    const town = townTile("p1");
    const tilesByKey = new Map([town, censusHall("p1")].map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true, undefined, undefined, undefined, new Set(), false);
    expect(summary?.nextPopulationTierUpgrade).toBeUndefined();
  });

  // Review of PR 3356: the quote counted a hall on the town's own tile, the charge (townHasCensusHallDiscount) doesn't.
  it("quotes the full price for a hall on the town tile itself, as the charge does", () => {
    const town = { ...townTile("p1"), economicStructureJson: JSON.stringify({ type: "CENSUS_HALL", status: "active", ownerId: "p1" }) };
    const tilesByKey = new Map([town].map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.nextPopulationTierUpgrade?.goldCost).toBe(40);
  });
});

