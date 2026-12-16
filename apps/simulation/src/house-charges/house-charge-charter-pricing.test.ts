import { describe, expect, it } from "vitest";
import type { PopulationTier } from "@border-empires/shared";
import { dealHouseCharges } from "./house-charge-dealing.js";
import { chargeRoadDistance, houseChargesWorldFor } from "./house-charges-world.js";
import { HARROWMERE, HOME, VELL, buildChargeWorld } from "./house-charges.test-helpers.js";

const WORLD = { width: 100, height: 80 };

describe("Charter pricing", () => {
  it("measures a road as the fewest 8-neighbour steps, wrapping the world", () => {
    expect(chargeRoadDistance(WORLD, { x: 10, y: 10 }, { x: 22, y: 22 })).toBe(12);
    expect(chargeRoadDistance(WORLD, { x: 10, y: 10 }, { x: 30, y: 13 })).toBe(20);
    expect(chargeRoadDistance(WORLD, { x: 2, y: 1 }, { x: 95, y: 78 })).toBe(7);
  });

  // Charter roads count diagonal steps (2026-12-11), so a diagonal pair is a short road. Priced on
  // Manhattan distance it scored 24 + 20 + 9 = 53 (2 pips); on road steps 12 + 20 + 9 = 41 (1 pip).
  it("prices a diagonal town pair on its road steps, not its Manhattan distance", () => {
    const tiles = buildChargeWorld();
    const town = (name: string, populationTier: PopulationTier) => ({ type: "MARKET" as const, populationTier, name });
    for (const key of [VELL, HARROWMERE]) {
      const { town: _removed, ...plain } = tiles.get(key)!;
      tiles.set(key, plain);
    }
    tiles.set("10,10", { ...tiles.get("10,10")!, town: town("Ostry", "TOWN") });
    tiles.set("22,22", { ...tiles.get("22,22")!, town: town("Kell", "TOWN") });
    const state = dealHouseCharges({ world: houseChargesWorldFor(tiles), tiles, playerId: "p1", home: HOME, worldSeed: 42, holders: () => 0, now: 1_000 });
    const charter = state?.offered.find((charge) => charge.kind === "CHARTER");
    expect(charter).toBeDefined();
    expect(charter!.targets.map((target) => target.name).sort()).toEqual(["Kell", "Ostry"]);
    expect(charter!.renown).toBe(1);
    expect(charter!.rarity).toBe("COMMON");
  });
});
