import { describe, expect, it } from "vitest";

import { chooseBestSiegeBatteryBuild, type StructurePlannerPlayer, type StructurePlannerTile } from "./structure-command-planner.js";

// Regression: siege auras don't stack (targetOutpostMult takes the best one),
// but the AI scored every tile touching the enemy the same, so it lined a
// border with adjacent batteries that added no attack after the first.

const PLAYER: StructurePlannerPlayer = {
  id: "ai-1",
  points: 1_000,
  manpower: 1_000,
  techIds: ["leatherworking"],
  strategicResources: { UMBRITE: 45 }
};

const own = (x: number, y: number, siegeStatus?: string, variant?: string, siegeOwner = "ai-1"): StructurePlannerTile => ({
  x,
  y,
  terrain: "LAND",
  ownerId: "ai-1",
  ownershipState: "SETTLED",
  ...(siegeStatus ? { siegeBattery: { ownerId: siegeOwner, status: siegeStatus, ...(variant ? { variant } : {}) } } : {})
});

// An enemy row at y=1 with a town on every tile, so any own tile at y=0 scores
// well over the 180 build threshold.
const world = (ownTiles: StructurePlannerTile[]) => {
  const enemies: StructurePlannerTile[] = [];
  for (let x = 0; x <= 20; x += 1) {
    enemies.push({ x, y: 1, terrain: "LAND", ownerId: "enemy-1", town: { populationTier: "TOWN" } });
  }
  return new Map([...ownTiles, ...enemies].map((t) => [`${t.x},${t.y}`, t] as const));
};

describe("chooseBestSiegeBatteryBuild aura coverage", () => {
  it("builds the first battery on an uncovered border", () => {
    const candidate = own(1, 0);
    expect(chooseBestSiegeBatteryBuild(PLAYER, [candidate], world([candidate]), [candidate])).toBe(candidate);
  });

  it.each(["active", "under_construction"])("does not add a battery next to an own %s battery covering the same enemy tiles", (status) => {
    const existing = own(0, 0, status);
    const candidate = own(1, 0);
    const owned = [existing, candidate];
    expect(chooseBestSiegeBatteryBuild(PLAYER, owned, world(owned), [candidate])).toBeUndefined();
  });

  it("still builds where the enemy tiles are outside every existing aura", () => {
    const existing = own(0, 0, "active");
    const nearby = own(2, 0);
    const far = own(12, 0);
    const owned = [existing, nearby, far];
    expect(chooseBestSiegeBatteryBuild(PLAYER, owned, world(owned), [nearby, far])).toBe(far);
  });

  it("ignores a battery that is being removed", () => {
    const existing = own(0, 0, "removing");
    const candidate = own(1, 0);
    const owned = [existing, candidate];
    expect(chooseBestSiegeBatteryBuild(PLAYER, owned, world(owned), [candidate])).toBe(candidate);
  });

  it("ignores a siege engine owned by someone else", () => {
    const existing = own(0, 0, "active", undefined, "other-player");
    const candidate = own(1, 0);
    const owned = [existing, candidate];
    expect(chooseBestSiegeBatteryBuild(PLAYER, owned, world(owned), [candidate])).toBe(candidate);
  });

  // Review of #3284: an old base battery must not block a stronger tier nearby,
  // since a Siege Tower's 1.8x beats the battery's 1.6x on the same ground.
  it("still builds a stronger tier next to an older, weaker battery", () => {
    const existing = own(0, 0, "active", "SIEGE_BATTERY");
    const candidate = own(1, 0);
    const owned = [existing, candidate];
    const towerPlayer = { ...PLAYER, techIds: ["leatherworking", "siegecraft"], strategicResources: { UMBRITE: 90 } };
    expect(chooseBestSiegeBatteryBuild(towerPlayer, owned, world(owned), [candidate])).toBe(candidate);
  });

  it("does not add a tower next to an own tower of the same tier", () => {
    const existing = own(0, 0, "active", "SIEGE_TOWER");
    const candidate = own(1, 0);
    const owned = [existing, candidate];
    const towerPlayer = { ...PLAYER, techIds: ["leatherworking", "siegecraft"], strategicResources: { UMBRITE: 90 } };
    expect(chooseBestSiegeBatteryBuild(towerPlayer, owned, world(owned), [candidate])).toBeUndefined();
  });
});
