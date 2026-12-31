/**
 * The AI judges EXPAND at the price the runtime will charge: the same
 * everywhere (owner decision 2026-12-31), halved by the Dominion "Expansion
 * Doctrine" pick (afc-dominion-4). It skips claims it can't pay for.
 */
import { describe, expect, it } from "vitest";
import { createAiExpandPricing } from "./ai-expand-pricing.js";
import { planAutomationCommand } from "./automation-command-planner.js";

const HOME = { x: 100, y: 100 };

const makeTile = (x: number, y: number, overrides: Partial<{ ownerId: string; ownershipState: string; resource: string }> = {}) => ({
  x,
  y,
  terrain: "LAND" as const,
  ...overrides
});

/** One owned FRONTIER origin per target, each target a FARM `distance` tiles north-west of home. */
const plan = (manpower: number, distances: number[]) => {
  const tiles = new Map<string, ReturnType<typeof makeTile>>();
  const origins = distances.map((distance) => {
    const origin = makeTile(HOME.x - distance + 1, HOME.y - distance, { ownerId: "ai-1", ownershipState: "FRONTIER" });
    const target = makeTile(HOME.x - distance, HOME.y - distance, { resource: "FARM" });
    tiles.set(`${origin.x},${origin.y}`, origin);
    tiles.set(`${target.x},${target.y}`, target);
    return origin;
  });
  return planAutomationCommand({
    playerId: "ai-1",
    points: 500,
    manpower,
    hasActiveLock: false,
    activeDevelopmentProcessCount: 0,
    frontierTiles: origins,
    expandPriceAnchors: [HOME],
    ownedTiles: origins,
    tilesByKey: tiles,
    // Past the free-beacon count so a free Relay Beacon can't stand in for EXPAND.
    ownedStructureCounts: { RELAY_BEACON: 5 },
    clientSeq: 2,
    issuedAt: 1000,
    sessionPrefix: "ai-runtime"
  });
};

describe("AI EXPAND price", () => {
  it("expands only once manpower covers the claim, near home or far", () => {
    for (const distance of [2, 10]) {
      expect(plan(9, [distance]).command?.type).not.toBe("EXPAND");
      expect(plan(10, [distance]).command).toMatchObject({ type: "EXPAND" });
    }
  });

  it("prices a Dominion House's claim at half", () => {
    const claim = { from: { x: 109, y: 100 }, target: { x: 110, y: 100 } };
    expect(createAiExpandPricing({ domainIds: ["afc-dominion-4"] }, [HOME], 500).priceAt(claim.from, claim.target)).toBe(5);
    expect(createAiExpandPricing({}, [HOME], 500).priceAt(claim.from, claim.target)).toBe(10);
  });

  it("scores a far claim no lower for its price", () => {
    const near = plan(500, [2]).diagnostic.utilityScores?.EXPAND ?? 0;
    expect(near).toBeGreaterThan(0);
    expect(plan(500, [10]).diagnostic.utilityScores?.EXPAND).toBe(near);
  });
});
