import { describe, expect, it } from "vitest";

import { planAutomationCommand } from "./automation-command-planner.js";

// AI Houses never built Weapons Factories and attacked whatever bordered them,
// so against a leader who had factories they lost fight after fight and stopped
// being a challenge. They now arm first and turn down fights they would lose.
const land = (x: number, y: number, ownerId: string) => ({ x, y, terrain: "LAND" as const, ownerId, ownershipState: "SETTLED" as const });
const town = { ...land(8, 8, "ai-1"), town: { type: "FARMING" as const, name: "Town", populationTier: "TOWN" as const } };
const support = land(7, 8, "ai-1");
const rival = land(9, 8, "human-1");

const plan = (overrides: Record<string, unknown> = {}) =>
  planAutomationCommand({
    playerId: "ai-1",
    points: 5_000,
    manpower: 2_000,
    manpowerCapacity: 3_000,
    techIds: ["masonry"],
    settledTileCount: 2,
    townCount: 1,
    incomePerMinute: 30,
    hasActiveLock: false,
    activeDevelopmentProcessCount: 0,
    frontierTiles: [town],
    ownedTiles: [town, support],
    tilesByKey: new Map([town, support, rival].map((tile) => [`${tile.x},${tile.y}`, tile] as const)),
    clientSeq: 4,
    issuedAt: 1_000,
    sessionPrefix: "ai-runtime",
    ownedStructureCounts: {},
    slotSupplyByResource: { FOOD: 4, TITANIUM: 2 },
    slotDemandByResource: { FOOD: 1 },
    defenceThreatened: true,
    defenceThreatPlayerIds: new Set(["human-1"]),
    ...overrides
  });
const facing = (noWarIndustryDefenseVulnerabilityMult: number) => ({
  hostileNeighbours: [{ playerId: "human-1", availableManpower: 5_000, attackModifiers: { noWarIndustryDefenseVulnerabilityMult } }]
});

describe("automation command planner: arms and odds", () => {
  it("builds its first Weapons Factory before a Fort, and the Fort once it has one", () => {
    expect(plan(facing(2)).command).toMatchObject({
      type: "BUILD_ECONOMIC_STRUCTURE",
      payloadJson: JSON.stringify({ x: 8, y: 8, structureType: "TITANIUM_WEAPONS_FACTORY" })
    });
    expect(plan({ ...facing(2), ownedStructureCounts: { TITANIUM_WEAPONS_FACTORY: 1 } }).command?.type).toBe("BUILD_FORT");
  });

  it("raises a flag against an even rival but not against one it would lose to", () => {
    // No free development slot: only fighting is left to choose.
    const busy = { activeDevelopmentProcessCount: 9 };
    expect(plan({ ...busy, ...facing(1) }).command?.type).toBe("SET_MUSTER");
    const outgunned = plan({ ...busy, ...facing(2) });
    expect(["SET_MUSTER", "ATTACK"]).not.toContain(outgunned.command?.type);
    expect(outgunned.diagnostic.poorOddsTargetCount).toBe(1);
  });

  it("builds the Fort first when a Titanium factory alone can't match a rival with both types", () => {
    const bothTypes = { titaniumWeaponsFactoryDefenseMult: 1.03, umbriteWeaponsFactoryDefenseMult: 1.015, noWarIndustryDefenseVulnerabilityMult: 2 };
    const neighbours = { hostileNeighbours: [{ playerId: "human-1", availableManpower: 5_000, attackModifiers: bothTypes }] };
    expect(plan(neighbours).command?.type).toBe("BUILD_FORT");
    expect(plan({ ...neighbours, slotSupplyByResource: { FOOD: 4, TITANIUM: 2, UMBRITE: 1 } }).command?.type).toBe("BUILD_ECONOMIC_STRUCTURE");
  });

  it("does not raise a flag again at ground its last flag turned down", () => {
    const busy = { activeDevelopmentProcessCount: 9, ...facing(1) };
    expect(plan(busy).command?.type).toBe("SET_MUSTER");
    expect(["SET_MUSTER", "ATTACK"]).not.toContain(plan({ ...busy, poorOddsTargetKeys: new Set(["9,8"]) }).command?.type);
  });

  it("builds no factory against Insurgents alone", () => {
    const insurgent = { ...land(9, 8, "barbarian-1"), ownershipState: "BARBARIAN" as const };
    const calm = { defenceThreatened: false, defenceThreatPlayerIds: undefined, tilesByKey: new Map([town, support, insurgent].map((tile) => [`${tile.x},${tile.y}`, tile] as const)) };
    expect(plan(calm).diagnostic.armsBuildCandidate).toBeUndefined();
    expect(plan(facing(2)).diagnostic.armsBuildCandidate).toBeDefined();
  });
});
