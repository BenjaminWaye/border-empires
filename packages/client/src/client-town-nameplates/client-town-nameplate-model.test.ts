import { describe, expect, it } from "vitest";
import type { Tile } from "../client-types.js";
import { formatPlatePopulation, townNameplateFor } from "./client-town-nameplate-model.js";

const town = (overrides: Partial<NonNullable<Tile["town"]>> = {}): NonNullable<Tile["town"]> => ({
  name: "Aldmoor", type: "FARMING", baseGoldPerMinute: 1, supportCurrent: 0, supportMax: 0, goldPerMinute: 1, cap: 0,
  isFed: true, population: 20_000, maxPopulation: 100_000, populationGrowthPerMinute: 5, populationTier: "TOWN",
  connectedTownCount: 0, connectedTownBonus: 0, hasManufactory: false, manufactoryActive: false, ...overrides
} as NonNullable<Tile["town"]>);
const tile = (overrides: Partial<Record<keyof Tile, unknown>> = {}): Tile =>
  ({ x: 4, y: 5, terrain: "LAND", ownerId: "me", ownershipState: "SETTLED", town: town(), ...overrides }) as Tile;

describe("townNameplateFor", () => {
  it("names an own town with its population and no status when all is well", () => {
    expect(townNameplateFor(tile(), "me", 0)).toMatchObject({ name: "Aldmoor", ownerId: "me", own: true, status: undefined, population: 20_000, growth: "growing" });
  });

  it("flags an own unfed town, matching the tile-menu unfed gate", () => {
    const unfed = tile({ town: town({ isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 }) });
    expect(townNameplateFor(unfed, "me", 0)).toMatchObject({ status: "unfed", growth: "paused" });
  });

  it("flags an own town that isn't garrisoned, ahead of every other status, until a garrison starts", () => {
    const frontier = tile({ ownershipState: "FRONTIER", town: town({ isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 }) });
    expect(townNameplateFor(frontier, "me", 0)).toMatchObject({ status: "ungarrisoned", growth: "paused" });
    expect(townNameplateFor(frontier, "me", 0, undefined, new Set(["4,5"]))?.status).toBeUndefined();
    expect(townNameplateFor(tile({ ownershipState: "FRONTIER", optimisticPending: "settle" }), "me", 0)?.status).toBeUndefined();
    expect(townNameplateFor(tile({ ownershipState: "FRONTIER", ownerId: "rival" }), "me", 0)?.status).toBeUndefined();
  });

  // Owner request 2026-11-25: an unruly City with plots left to garrison showed only the unruly badge.
  it("shows the garrison badge on a garrisoned town with plots left to garrison, ahead of unruly, without growth pausing", () => {
    const city = tile({ town: town({ populationTier: "CITY" }) });
    const plate = townNameplateFor(city, "me", 0, new Set(["4,5"]), undefined, () => true);
    expect(plate).toMatchObject({ status: "plots", growth: "growing" });
    expect(townNameplateFor(city, "me", 0, new Set(["4,5"]), undefined, () => false)?.status).toBe("unruly");
    expect(townNameplateFor(tile({ ownershipState: "FRONTIER" }), "me", 0, undefined, undefined, () => true)?.status).toBe("ungarrisoned");
    expect(townNameplateFor(city, "rival", 0, undefined, undefined, () => true)?.status).toBeUndefined();
  });

  // Review of PR #3025: plots must not hide a starving town, and must not hide a war pause.
  it("keeps unfed ahead of plots, and keeps growth paused under a nearby war when plots win the badge", () => {
    const unfedCity = tile({ town: town({ populationTier: "CITY", isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 }) });
    expect(townNameplateFor(unfedCity, "me", 0, undefined, undefined, () => true)?.status).toBe("unfed");
    const atWar = tile({ town: town({ populationTier: "CITY", nearbyWarPausedUntil: 10_000 } as Partial<NonNullable<Tile["town"]>>) });
    expect(townNameplateFor(atWar, "me", 0, undefined, undefined, () => true)).toMatchObject({ status: "plots", growth: "paused" });
  });

  it("flags an own large town short of biota as unruly, below unfed", () => {
    const city = tile({ town: town({ populationTier: "CITY" }) });
    expect(townNameplateFor(city, "me", 0, new Set(["4,5"]))?.status).toBe("unruly");
    expect(townNameplateFor(city, "me", 0, new Set())?.status).toBeUndefined();
    const unfedCity = tile({ town: town({ populationTier: "CITY", isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 }) });
    expect(townNameplateFor(unfedCity, "me", 0, new Set(["4,5"]))?.status).toBe("unfed");
    expect(townNameplateFor(city, "rival", 0, new Set(["4,5"]))?.status).toBeUndefined();
  });

  it("flags upgrade-ready and nearby-war, with war outranking upgrade", () => {
    const ready = town({ nextPopulationTierUpgrade: { available: true } } as Partial<NonNullable<Tile["town"]>>);
    expect(townNameplateFor(tile({ town: ready }), "me", 0)?.status).toBe("upgrade");
    const atWar = { ...ready, nearbyWarPausedUntil: 10_000 } as NonNullable<Tile["town"]>;
    expect(townNameplateFor(tile({ town: atWar }), "me", 0)?.status).toBe("war");
  });

  it("never shows status on a rival's town, and skips fogged towns", () => {
    const rival = tile({ ownerId: "rival", town: town({ isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 }) });
    expect(townNameplateFor(rival, "me", 0)).toMatchObject({ own: false, status: undefined, population: undefined });
    expect(townNameplateFor(tile({ fogged: true }), "me", 0)).toBeUndefined();
  });

  it("names a neutral town, without owner, status or population, ranked below any owned town of any tier", () => {
    const neutral = tile({ ownerId: undefined, ownershipState: undefined, town: town({ isFed: false, goldPerMinute: 0, populationGrowthPerMinute: 0 }) });
    expect(townNameplateFor(neutral, "me", 0)).toMatchObject({ name: "Aldmoor", ownerId: undefined, own: false, status: undefined, population: undefined, growth: undefined });
    expect(townNameplateFor(neutral, "", 0)?.own).toBe(false);
    const neutralMetropolis = tile({ ownerId: undefined, town: town({ populationTier: "METROPOLIS" }) });
    const rivalSettlement = tile({ ownerId: "rival", town: town({ populationTier: "SETTLEMENT" }) });
    expect(townNameplateFor(neutralMetropolis, "me", 0)!.rank).toBeLessThan(townNameplateFor(rivalSettlement, "me", 0)!.rank);
    expect(townNameplateFor(rivalSettlement, "me", 0)!.rank).toBeLessThan(townNameplateFor(tile({ town: town({ populationTier: "SETTLEMENT" }) }), "me", 0)!.rank);
  });
});

describe("townNameplateFor growth mark", () => {
  it("leaves a town at its cap, or with a rounded near-zero rate, unmarked", () => {
    expect(townNameplateFor(tile({ town: town({ populationGrowthPerMinute: 0 }) }), "me", 0)?.growth).toBeUndefined();
    expect(townNameplateFor(tile({ town: town({ populationGrowthPerMinute: 0.0004 }) }), "me", 0)?.growth).toBeUndefined();
  });

  it("marks an unfed settlement paused even though it gets no unfed bubble", () => {
    const settlement = tile({ town: town({ populationTier: "SETTLEMENT", isFed: false, goldPerMinute: 1, populationGrowthPerMinute: 0 }) });
    expect(townNameplateFor(settlement, "me", 0)).toMatchObject({ status: undefined, growth: "paused" });
  });

  it("marks a town whose growth a Worldbreaker Shot ended as not growing", () => {
    expect(townNameplateFor(tile({ town: town({ growthEndedByWorldbreaker: true }) }), "me", 0)).toMatchObject({ growth: "paused" });
  });

  it("never marks a rival town", () => {
    expect(townNameplateFor(tile({ ownerId: "rival" }), "me", 0)?.growth).toBeUndefined();
  });
});

describe("formatPlatePopulation", () => {
  it("shortens population to fit the end of a plate", () => {
    expect(formatPlatePopulation(940)).toBe("940");
    expect(formatPlatePopulation(9_800)).toBe("9.8k");
    expect(formatPlatePopulation(2_000)).toBe("2k");
    expect(formatPlatePopulation(48_200)).toBe("48k");
    expect(formatPlatePopulation(999_700)).toBe("1M");
    expect(formatPlatePopulation(1_400_000)).toBe("1.4M");
  });
});
