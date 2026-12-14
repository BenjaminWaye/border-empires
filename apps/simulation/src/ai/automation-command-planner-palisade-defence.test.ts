import { describe, expect, it } from "vitest";

import { planAutomationCommand } from "./automation-command-planner.js";

// Regression for House Kettleford (production ai-7, 2026-12-14): ~1,000
// manpower, below its 1,233 war reserve, no Fort tech, losing garrisons to a
// stronger neighbour, and it never fortified. A threatened AI House now
// garrisons the border with a Palisade, paid from the war reserve if need be.
const town = { x: 8, y: 8, terrain: "LAND" as const, ownerId: "ai-1", ownershipState: "SETTLED", town: { type: "FARMING" as const, name: "Town", populationTier: "TOWN" as const } };
const enemyA = { x: 9, y: 8, terrain: "LAND" as const, ownerId: "human-1", ownershipState: "SETTLED" };
const enemyB = { x: 8, y: 9, terrain: "LAND" as const, ownerId: "human-1", ownershipState: "SETTLED" };

const kettleford = (overrides: Record<string, unknown> = {}) =>
  planAutomationCommand({
    playerId: "ai-1",
    points: 5_000,
    manpower: 1_000,
    manpowerCapacity: 12_330,
    techIds: [],
    settledTileCount: 3,
    townCount: 1,
    incomePerMinute: 6,
    hasActiveLock: false,
    activeDevelopmentProcessCount: 0,
    frontierTiles: [],
    ownedTiles: [town],
    tilesByKey: new Map([["8,8", town], ["9,8", enemyA], ["8,9", enemyB]]),
    clientSeq: 4,
    issuedAt: 1_000,
    sessionPrefix: "ai-runtime",
    slotSupplyByResource: { FOOD: 4 },
    slotDemandByResource: { FOOD: 1 },
    ...overrides
  });

describe("automation command planner — palisade defence", () => {
  it("garrisons an exposed town with a Palisade when a stronger neighbour threatens it", () => {
    const result = kettleford({ defenceThreatened: true, defenceThreatPlayerIds: new Set(["human-1"]) });
    expect(result.command).toMatchObject({
      type: "BUILD_ECONOMIC_STRUCTURE",
      payloadJson: JSON.stringify({ x: 8, y: 8, structureType: "PALISADE" })
    });
  });

  it("opens the war reserve to defence only when threatened", () => {
    // 1,000 manpower sits under the 1,233 reserve: unthreatened, builds may
    // spend only the 50 build floor, so a 300-manpower Fort is out of reach.
    const fortReady = { techIds: ["masonry"], slotSupplyByResource: { FOOD: 4, TITANIUM: 2 }, slotDemandByResource: { FOOD: 1 } };
    expect(kettleford(fortReady).command?.type).not.toBe("BUILD_FORT");
    expect(kettleford({ ...fortReady, defenceThreatened: true, defenceThreatPlayerIds: new Set(["human-1"]) }).command).toMatchObject({ type: "BUILD_FORT", payloadJson: JSON.stringify({ x: 8, y: 8 }) });
  });

  it("fortifies only the garrison facing the threatening House, not an interior town", () => {
    // The town faces human-2 (weaker, not a threat); human-1 is the threat but borders no candidate.
    const result = kettleford({ defenceThreatened: true, defenceThreatPlayerIds: new Set(["human-9"]) });
    expect(result.command?.payloadJson ?? "").not.toContain("PALISADE");
    expect(result.command?.type).not.toBe("BUILD_FORT");
  });

  it("keeps a calm AI House off Palisades", () => {
    expect(kettleford().command?.payloadJson ?? "").not.toContain("PALISADE");
  });

  it("does not build a Palisade without a free FOOD slot", () => {
    const result = kettleford({ defenceThreatened: true, defenceThreatPlayerIds: new Set(["human-1"]), slotSupplyByResource: { FOOD: 1 }, slotDemandByResource: { FOOD: 1 } });
    expect(result.command?.payloadJson ?? "").not.toContain("PALISADE");
  });
});
