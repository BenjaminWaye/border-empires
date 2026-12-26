import { describe, expect, it } from "vitest";

import type { StructurePlannerPlayer, StructurePlannerTile } from "../structure-command-planner.js";
import { armsBuildCanCloseGap, chooseArmsBuild, type ArmsBuildSkips } from "./arms-build-planner.js";

const tile = (x: number, y: number, overrides: Partial<StructurePlannerTile> = {}): StructurePlannerTile => ({
  x, y, terrain: "LAND", ownerId: "ai-1", ownershipState: "SETTLED", ...overrides
});
const town = (overrides: Partial<StructurePlannerTile> = {}) => tile(5, 5, { town: { populationTier: "TOWN" }, ...overrides });
const player = (overrides: Partial<StructurePlannerPlayer> = {}): StructurePlannerPlayer => ({
  id: "ai-1", points: 1_000, manpower: 1_000, techIds: ["masonry", "leatherworking"],
  slotSupplyByResource: { TITANIUM: 1, UMBRITE: 1 }, slotDemandByResource: {}, ownedStructureCounts: {}, ...overrides
});
const choose = (p: StructurePlannerPlayer, tiles = [town(), tile(6, 5)], skips?: ArmsBuildSkips) =>
  chooseArmsBuild(p, tiles, new Map(tiles.map((t) => [`${t.x},${t.y}`, t] as const)), tiles, skips);

describe("chooseArmsBuild", () => {
  it("builds the first Titanium Weapons Factory at a town with an open support tile", () => {
    expect(choose(player())).toEqual({ x: 5, y: 5, structureType: "TITANIUM_WEAPONS_FACTORY" });
  });

  it("moves on to the Umbrite one, then stops: extra copies add little", () => {
    expect(choose(player({ ownedStructureCounts: { TITANIUM_WEAPONS_FACTORY: 1 } }))?.structureType).toBe("UMBRITE_WEAPONS_FACTORY");
    expect(choose(player({ ownedStructureCounts: { TITANIUM_WEAPONS_FACTORY: 1, UMBRITE_WEAPONS_FACTORY: 1 } }))).toBeUndefined();
  });

  it("needs the module, a free slot and the manpower", () => {
    expect(choose(player({ techIds: [] }))).toBeUndefined();
    expect(choose(player({ slotSupplyByResource: { TITANIUM: 0, UMBRITE: 0 } }))).toBeUndefined();
    expect(choose(player({ manpower: 99 }))).toBeUndefined();
  });

  it("skips a town that just refused this factory", () => {
    expect(choose(player({ blockedActionKeys: new Set(["BUILD_ECONOMIC_STRUCTURE:5,5:TITANIUM_WEAPONS_FACTORY"]) }))?.structureType).toBe("UMBRITE_WEAPONS_FACTORY");
  });

  it("does not call a town that just refused a missing site", () => {
    const skips: ArmsBuildSkips = { noSite: 0 };
    const refused = { techIds: ["masonry"], blockedActionKeys: new Set(["BUILD_ECONOMIC_STRUCTURE:5,5:TITANIUM_WEAPONS_FACTORY"]) };
    expect(choose(player(refused), undefined, skips)).toBeUndefined();
    expect(skips.noSite).toBe(0);
  });

  it("reports a wanted factory with nowhere to stand, and offers none at a settlement", () => {
    const skips: ArmsBuildSkips = { noSite: 0 };
    expect(choose(player(), [town()], skips)).toBeUndefined();
    expect(skips.noSite).toBe(1);
    expect(choose(player(), [town({ town: { populationTier: "SETTLEMENT" } }), tile(6, 5)])).toBeUndefined();
  });
});

describe("armsBuildCanCloseGap", () => {
  const titanium = { x: 5, y: 5, structureType: "TITANIUM_WEAPONS_FACTORY" as const };
  const rival = (titaniumMult: number, umbriteMult: number) => [{
    playerId: "human-1", availableManpower: 900,
    attackModifiers: { titaniumWeaponsFactoryDefenseMult: titaniumMult, umbriteWeaponsFactoryDefenseMult: umbriteMult }
  }];
  const noUmbrite = player({ slotSupplyByResource: { TITANIUM: 1, UMBRITE: 0 } });

  it("is false only when the rival also has a type this House can't field", () => {
    expect(armsBuildCanCloseGap(titanium, noUmbrite, rival(1.03, 1.015))).toBe(false);
    expect(armsBuildCanCloseGap(titanium, noUmbrite, rival(1.03, 1))).toBe(true);
    expect(armsBuildCanCloseGap(titanium, player(), rival(1.03, 1.015))).toBe(true);
    expect(armsBuildCanCloseGap(titanium, noUmbrite, rival(1, 1))).toBe(true);
  });
});
