import { describe, expect, it } from "vitest";
import {
  ANCILLARY_DEPOT_MANPOWER_CAP_BONUS,
  MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN,
  MANUFACTORY_GOLD_PRODUCTION_BONUS,
  percentLabel,
  plainTownCoinPerMinute,
  TOWN_BASE_GOLD_PER_MIN
} from "@border-empires/game-domain";
import { TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING, WEAPONS_WORKSHOP_ATTACK_MULT_PER_BUILDING } from "@border-empires/shared";
import { buildTownSummary } from "./live-town-summary.js";
import { keyFor } from "./snapshot-tile-cache.js";

type FixtureTile = Record<string, unknown> & { x: number; y: number };

const townTile = (x: number, y: number, ownerId: string): FixtureTile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  townType: "MARKET",
  townPopulationTier: "TOWN",
  townJson: JSON.stringify({ type: "MARKET", populationTier: "TOWN", population: 20_000, maxPopulation: 100_000 })
});

const supportTile = (x: number, y: number, ownerId: string, structureType?: string): FixtureTile => ({
  x,
  y,
  terrain: "LAND",
  ownerId,
  ownershipState: "SETTLED",
  ...(structureType ? { economicStructureJson: JSON.stringify({ type: structureType, status: "active", ownerId }) } : {})
});

describe("buildTownSummary — townModifierTotals (unified building modifier display, stage 3)", () => {
  it("sums a flat, additive-per-copy modifier (manpower cap) across every active Ancillary Depot in the support ring, under a '<count> Ancillary Depots' heading", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [
      town,
      supportTile(11, 10, ownerId, "ANCILLARY_DEPOT"),
      supportTile(9, 10, ownerId, "ANCILLARY_DEPOT"),
      supportTile(10, 11, ownerId)
    ];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.townModifierTotals).toContainEqual({
      heading: "2 Ancillary Depots",
      modifiers: [{ statLabel: "Manpower cap", valueText: `+${ANCILLARY_DEPOT_MANPOWER_CAP_BONUS * 2}`, tone: "positive" }]
    });
  });

  it("omits townModifierTotals when no aggregate-eligible support buildings are present", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [town, supportTile(11, 10, ownerId)];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.townModifierTotals ?? []).toEqual([]);
  });

  // Regression: Weapons Workshop and Titanium Weapons Factory used to be
  // merged into one combined, unlabeled "Empire attack" total. Each building
  // type now gets its own heading and its own total instead, so the panel
  // always shows which building a number came from.
  it("gives Weapons Workshop and Titanium Weapons Factory separate headings/totals for Empire attack", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [
      town,
      supportTile(11, 10, ownerId, "WEAPONS_WORKSHOP"),
      supportTile(9, 10, ownerId, "TITANIUM_WEAPONS_FACTORY")
    ];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    const workshopPercent = WEAPONS_WORKSHOP_ATTACK_MULT_PER_BUILDING * 100;
    const factoryPercent = TITANIUM_WEAPONS_FACTORY_ATTACK_MULT_PER_BUILDING * 100;
    expect(summary?.townModifierTotals).toContainEqual({
      heading: "1 Weapons Workshop",
      modifiers: expect.arrayContaining([{ statLabel: "Empire attack", valueText: percentLabel(workshopPercent), tone: "positive" }])
    });
    expect(summary?.townModifierTotals).toContainEqual({
      heading: "1 Titanium Weapons Factory",
      modifiers: expect.arrayContaining([{ statLabel: "Empire attack", valueText: percentLabel(factoryPercent), tone: "positive" }])
    });
  });

  it("aggregates Manufactory gold production non-linearly (via the live count) instead of a naive per-copy multiply, under a '<count> Manufactory' heading", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [
      town,
      supportTile(11, 10, ownerId, "MANUFACTORY"),
      supportTile(9, 10, ownerId, "MANUFACTORY"),
      supportTile(10, 11, ownerId, "MANUFACTORY")
    ];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    // Two of the three touch the one below the town: 1.25 + 1.25 + 1.5 plain copies (building-site/).
    const expectedPercent = MANUFACTORY_GOLD_PRODUCTION_BONUS * 100 * 4;
    expect(summary?.townModifierTotals).toContainEqual({
      heading: "3 Manufactories",
      modifiers: expect.arrayContaining([{ statLabel: "Coin production", valueText: percentLabel(expectedPercent), tone: "positive" }])
    });
  });
});

// Manufactory-style town attribution: an EXCHANGE-mode converter (Aether
// Condenser/Titanium Works/Umbrite Works) in a town's support ring folds its
// gold into that town's own production and surfaces a "Sell Off gold"
// modifier under a "<count> <Building>" heading, exactly like Manufactory.
describe("buildTownSummary — converter town-support attribution", () => {
  const converterSupportTile = (x: number, y: number, ownerId: string, type: string, converterMode?: string): FixtureTile => ({
    x,
    y,
    terrain: "LAND",
    ownerId,
    ownershipState: "SETTLED",
    economicStructureJson: JSON.stringify({ type, status: "active", ownerId, ...(converterMode ? { converterMode } : {}) })
  });

  it("folds an EXCHANGE-mode Aether Condenser's gold into the town's goldPerMinute", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [town, converterSupportTile(11, 10, ownerId, "AETHER_CONDENSER", "EXCHANGE")];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const fedTownKeys = new Set([keyFor(10, 10)]);
    const withConverter = buildTownSummary(town as never, undefined, tilesByKey, fedTownKeys, true);
    expect(withConverter?.goldPerMinute).toBeCloseTo(plainTownCoinPerMinute(1, 1) + 10 / 1440, 5) // selling off its slot also starts the town's own coin;
  });

  it("surfaces a 'Sell Off gold' modifier under a '1 Aether Condenser' heading", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [town, converterSupportTile(11, 10, ownerId, "AETHER_CONDENSER", "EXCHANGE")];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.townModifierTotals).toContainEqual({
      heading: "1 Aether Condenser",
      modifiers: [{ statLabel: "Sell Off coin", valueText: "+10", tone: "positive" }]
    });
  });

  it("does not attribute a REFINE-mode (default) converter's gold to the town — it produces no gold at all", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [town, converterSupportTile(11, 10, ownerId, "AETHER_CONDENSER")];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.townModifierTotals ?? []).toEqual([]);
  });

  // Regression test: Manufactory (and other TOWN_MODIFIER_AGGREGATE_TYPES
  // members with "same_tile"/"town_support" placementMode) can legally be
  // built directly on the town's own tile, not only its support ring — the
  // support-ring dx/dy loop used to skip (0,0) entirely, so an on-tile
  // Manufactory was silently never counted, leaving hasManufactory/
  // manufactoryCount/townModifierTotals all reporting zero for a town whose
  // owner could plainly see the structure built on it.
  it("counts a Manufactory built directly on the town's own tile, not just its support ring", () => {
    const ownerId = "p1";
    const town: FixtureTile = {
      ...townTile(10, 10, ownerId),
      economicStructureJson: JSON.stringify({ type: "MANUFACTORY", status: "active", ownerId })
    };
    const tiles: FixtureTile[] = [town];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const summary = buildTownSummary(town as never, undefined, tilesByKey, new Set(), true);
    expect(summary?.hasManufactory).toBe(true);
    expect(summary?.manufactoryCount).toBe(1);
    expect(summary?.townModifierTotals).toContainEqual(
      expect.objectContaining({ heading: "1 Manufactory" })
    );
  });
});

describe("buildTownSummary — goldPerMinute", () => {
  it("restores a legacy coast as a coastal town stacked on desert", () => {
    const ownerId = "p1";
    const town: FixtureTile = { ...townTile(10, 10, ownerId), landBiome: "COASTAL_SAND" };
    const summary = buildTownSummary(town as never, undefined, new Map([[keyFor(10, 10), town as never]]), new Set([keyFor(10, 10)]), true);

    expect(summary?.terrainProfile).toBe("DESERT");
    expect(summary?.coastal).toBe(true);
    expect(summary?.baseGoldPerMinute).toBeCloseTo(TOWN_BASE_GOLD_PER_MIN * 1.92, 4);
  });

  // Regression test: this formula used to duplicate townGoldPerMinuteForPlayer
  // (player-update-economy.ts) without its trailing "+ MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN
  // * manufactoryCount" term — each Manufactory' own flat +1 gold/day-per-copy
  // bonus (separate from its % production multiplier) silently never showed
  // up in a town's displayed gold production. Exactly the "duplicate-logic
  // risk this codebase has hit before" this file's own comments elsewhere
  // warn about.
  it("includes each active Manufactory' flat gold/min bonus, not just its % production multiplier", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [
      town,
      supportTile(11, 10, ownerId, "MANUFACTORY"),
      supportTile(9, 10, ownerId)
    ];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const fedTownKeys = new Set([keyFor(10, 10)]);
    const summary = buildTownSummary(town as never, undefined, tilesByKey, fedTownKeys, true);
    const expectedGoldPerMinute =
      TOWN_BASE_GOLD_PER_MIN * (1 + MANUFACTORY_GOLD_PRODUCTION_BONUS) + MANUFACTORY_FLAT_GOLD_BONUS_PER_MIN;
    // buildTownSummary rounds goldPerMinute before returning it — compare
    // at reduced precision rather than exact float equality.
    expect(summary?.goldPerMinute).toBeCloseTo(expectedGoldPerMinute, 4);
  });
});

describe("buildTownSummary — firstThreeTown wire fields", () => {
  // Regression: Mercantile Charter's firstThreeTownsGoldOutputMult/
  // firstThreeTownsPopulationGrowthMult were already folded into
  // goldPerMinute/populationGrowthPerMinute, but never put on the returned
  // town object itself — the tile overview's modifier list had no field to
  // read, so the bonus applied invisibly with no on-screen indication.
  it("includes firstThreeTownGoldMult/firstThreeTownPopGrowthMult when the town is one of the owner's first three and they hold Mercantile Charter", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [town, supportTile(11, 10, ownerId)];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const fedTownKeys = new Set([keyFor(10, 10)]);
    const firstThreeTownKeys = new Set([keyFor(10, 10)]);
    const player = { id: ownerId, techIds: new Set<string>(), domainIds: new Set(["mercantile-charter"]) };
    const summary = buildTownSummary(town as never, player as never, tilesByKey, fedTownKeys, true, undefined, firstThreeTownKeys);
    expect(summary?.firstThreeTownGoldMult).toBeCloseTo(1.5, 5);
    expect(summary?.firstThreeTownPopGrowthMult).toBeCloseTo(1.25, 5);
  });

  it("omits firstThreeTownGoldMult/firstThreeTownPopGrowthMult when the town isn't in the owner's first three", () => {
    const ownerId = "p1";
    const town = townTile(10, 10, ownerId);
    const tiles: FixtureTile[] = [town, supportTile(11, 10, ownerId)];
    const tilesByKey = new Map(tiles.map((t) => [keyFor(t.x, t.y), t as never]));
    const fedTownKeys = new Set([keyFor(10, 10)]);
    const player = { id: ownerId, techIds: new Set<string>(), domainIds: new Set(["mercantile-charter"]) };
    const summary = buildTownSummary(town as never, player as never, tilesByKey, fedTownKeys, true, undefined, new Set());
    expect(summary?.firstThreeTownGoldMult).toBeUndefined();
    expect(summary?.firstThreeTownPopGrowthMult).toBeUndefined();
  });
});
