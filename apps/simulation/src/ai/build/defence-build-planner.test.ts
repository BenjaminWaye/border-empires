import { describe, expect, it } from "vitest";

import type { StructurePlannerPlayer, StructurePlannerTile } from "../structure-command-planner.js";
import { chooseBestDefenceBuild } from "./defence-build-planner.js";

const tile = (x: number, y: number, overrides: Partial<StructurePlannerTile> = {}): StructurePlannerTile => ({ x, y, terrain: "LAND", ...overrides });
const town = tile(0, 0, { ownerId: "ai-1", ownershipState: "SETTLED", town: { populationTier: "TOWN" } });
const enemy = tile(1, 0, { ownerId: "human-1", ownershipState: "SETTLED" });
const world = (site: StructurePlannerTile = town) => new Map([["0,0", site], ["1,0", enemy]]);
const player = (overrides: Partial<StructurePlannerPlayer> = {}): StructurePlannerPlayer => ({ id: "ai-1", points: 1_000, manpower: 1_000, techIds: [], ...overrides });
const choose = (p: StructurePlannerPlayer, site: StructurePlannerTile = town, slots = { freeTitaniumSlots: 2, freeFoodSlots: 1 }) =>
  chooseBestDefenceBuild(p, [site], world(site), [site], { ...slots, threatPlayerIds: new Set(["human-1"]) });

describe("chooseBestDefenceBuild", () => {
  it("picks a Palisade when the AI has no Fort tech", () => {
    expect(choose(player())).toEqual({ x: 0, y: 0, variant: "PALISADE" });
  });

  it("fortifies only garrisons bordering a threatening House", () => {
    const interiorTown = tile(5, 5, { ownerId: "ai-1", ownershipState: "SETTLED", town: { populationTier: "TOWN" } });
    const both = new Map([["0,0", town], ["1,0", enemy], ["5,5", interiorTown]]);
    expect(chooseBestDefenceBuild(player(), [town, interiorTown], both, [interiorTown], { freeFoodSlots: 1, threatPlayerIds: new Set(["human-1"]) })).toBeUndefined();
    expect(chooseBestDefenceBuild(player(), [town], world(), [town], { freeFoodSlots: 1, threatPlayerIds: new Set(["someone-else"]) })).toBeUndefined();
  });

  it("offers no Palisade unless allowed (a calm AI)", () => {
    expect(chooseBestDefenceBuild(player(), [town], world(), [town], { freeFoodSlots: 1 })).toBeUndefined();
  });

  it("prefers the Fort tier when it has masonry and can pay", () => {
    expect(choose(player({ techIds: ["masonry"] }))).toEqual({ x: 0, y: 0, variant: "FORT" });
  });

  it("falls back to a Palisade when the Fort is unaffordable", () => {
    expect(choose(player({ techIds: ["masonry"], manpower: 100 }))).toEqual({ x: 0, y: 0, variant: "PALISADE" });
  });

  it("needs a free FOOD slot and the Palisade's manpower", () => {
    expect(choose(player(), town, { freeTitaniumSlots: 2, freeFoodSlots: 0 })).toBeUndefined();
    expect(choose(player({ manpower: 29 }))).toBeUndefined();
  });

  it("may share a tile with an economic structure, never with a siege engine or a fort", () => {
    const withFarm = { ...town, economicStructure: { ownerId: "ai-1", type: "FARMSTEAD", status: "active" } } as StructurePlannerTile;
    expect(choose(player(), withFarm)).toEqual({ x: 0, y: 0, variant: "PALISADE" });
    expect(choose(player(), { ...town, siegeBattery: { ownerId: "ai-1", status: "active" } } as StructurePlannerTile)).toBeUndefined();
    expect(choose(player(), { ...town, fort: { ownerId: "ai-1", status: "active" } })).toBeUndefined();
  });

  it("skips a quiet interior garrison", () => {
    const owned = (x: number, y: number) => tile(x, y, { ownerId: "ai-1", ownershipState: "SETTLED" });
    const interior = owned(5, 5);
    const neighbours = [owned(4, 5), owned(6, 5), owned(5, 4), owned(5, 6), owned(4, 4), owned(6, 6), owned(4, 6), owned(6, 4)];
    const ownedWorld = new Map([interior, ...neighbours].map((t) => [`${t.x},${t.y}`, t] as const));
    expect(chooseBestDefenceBuild(player(), [interior], ownedWorld, [interior], { freeFoodSlots: 1, threatPlayerIds: new Set(["human-1"]) })).toBeUndefined();
  });
});
