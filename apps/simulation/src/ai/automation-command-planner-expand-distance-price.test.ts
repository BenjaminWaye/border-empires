/**
 * The AI judges EXPAND at the price the runtime will charge: distance from
 * the House's nearest settled town, AFC or dock (expand-manpower-price.ts,
 * owner decision 2026-12-05), with the Dominion "Expansion Doctrine" pick
 * (afc-dominion-4) halving the distance surcharge. It skips claims it can't
 * pay for, prefers near claims to equally good far ones, and scores EXPAND
 * lower the further the claim it would send (ai-expand-pricing.ts).
 */
import { describe, expect, it } from "vitest";
import { planAutomationCommand } from "./automation-command-planner.js";

const HOME = { x: 100, y: 100 };

const makeTile = (x: number, y: number, overrides: Partial<{ ownerId: string; ownershipState: string; resource: string }> = {}) => ({
  x,
  y,
  terrain: "LAND" as const,
  ...overrides
});

/**
 * One owned FRONTIER origin per target, each target a FARM `distance` tiles
 * north-west of home, so a far target sorts first on a score tie: preferring
 * the near one must come from its price.
 */
const plan = (manpower: number, distances: number[], domainIds?: string[]) => {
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
    ...(domainIds ? { domainIds } : {}),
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

const targetOf = (result: ReturnType<typeof plan>): { toX: number; toY: number } | undefined =>
  result.command ? (JSON.parse(result.command.payloadJson) as { toX: number; toY: number }) : undefined;

describe("AI EXPAND distance price", () => {
  // 10 tiles from home: 10 + 7 × 5 = 45; with Expansion Doctrine 10 + floor(17.5) = 27.
  it("expands only once manpower covers the claim's distance price", () => {
    expect(plan(44, [10]).command?.type).not.toBe("EXPAND");
    expect(plan(45, [10]).command).toMatchObject({ type: "EXPAND" });
  });

  it("prices a Dominion House's claim with half the distance surcharge", () => {
    expect(plan(27, [10], ["afc-dominion-4"]).command).toMatchObject({ type: "EXPAND" });
    expect(plan(27, [10]).command?.type).not.toBe("EXPAND");
  });

  it("prefers the nearer of two equally good claims", () => {
    expect(targetOf(plan(500, [2, 10]))).toMatchObject({ toX: 98, toY: 98 });
  });

  it("scores EXPAND lower when its claim lies further from home", () => {
    const near = plan(500, [2]).diagnostic.utilityScores?.EXPAND ?? 0;
    const far = plan(500, [10]).diagnostic.utilityScores?.EXPAND ?? 0;
    expect(near).toBeGreaterThan(0);
    expect(far).toBeLessThan(near);
  });
});
