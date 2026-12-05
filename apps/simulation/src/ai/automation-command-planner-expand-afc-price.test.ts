/**
 * The AI must judge EXPAND at the price the runtime will actually charge.
 *
 * EXPAND's manpower price scales with the frontier a House holds
 * (expand-manpower-cost.ts: 50 at 1,000 frontier tiles, 100 at 2,000), and the
 * Dominion "Expansion Doctrine" AFC pick (afc-dominion-4) prices it on half
 * that frontier. The runtime applied the discount; the AI planner priced the
 * raw frontier count, so a Dominion House sitting on enough manpower to expand
 * believed it could not, and the planner never weighed EXPAND against its other
 * options (Relay Beacon, builds, WAIT) at the real price.
 */
import { describe, expect, it } from "vitest";
import { expandManpowerCostForFrontierCount } from "@border-empires/shared";

import { buildDockLinksByDockTileKey } from "../dock-network/dock-network.js";
import { expandManpowerPriceForPlayer } from "../expand-manpower-price/expand-manpower-price.js";
import { planAutomationCommand } from "./automation-command-planner.js";

const FRONTIER_TILES = 1_000;

const makeTile = (x: number, y: number, overrides: Partial<{ ownerId: string; ownershipState: string; dockId: string; resource: string }> = {}) => ({
  x,
  y,
  terrain: "LAND" as const,
  ...overrides
});

const plan = (manpower: number, domainIds?: string[]) => {
  const ownedDock = makeTile(10, 10, { ownerId: "ai-1", ownershipState: "SETTLED", dockId: "dock-a" });
  const linkedDock = makeTile(50, 50, { dockId: "dock-b" });
  const target = makeTile(51, 50, { resource: "FARM" });
  // Frontier the House holds elsewhere: it sets the EXPAND price, nothing else
  // (none of these tiles is in tilesByKey, so none offers a target).
  const heldFrontier = Array.from({ length: FRONTIER_TILES - 1 }, (_, index) =>
    makeTile(200 + (index % 40), 200 + Math.floor(index / 40), { ownerId: "ai-1", ownershipState: "FRONTIER" })
  );
  return planAutomationCommand({
    playerId: "ai-1",
    points: 500,
    manpower,
    ...(domainIds ? { domainIds } : {}),
    hasActiveLock: false,
    activeDevelopmentProcessCount: 0,
    frontierTiles: [ownedDock, ...heldFrontier],
    ownedTiles: [ownedDock],
    tilesByKey: new Map([
      ["10,10", ownedDock],
      ["50,50", linkedDock],
      ["51,50", target]
    ]),
    dockLinksByDockTileKey: buildDockLinksByDockTileKey([
      { dockId: "dock-a", tileKey: "10,10", pairedDockId: "dock-b", connectedDockIds: ["dock-b"] },
      { dockId: "dock-b", tileKey: "50,50", pairedDockId: "dock-a", connectedDockIds: ["dock-a"] }
    ]),
    // Past the free-beacon count so a free Relay Beacon can't stand in for EXPAND.
    ownedStructureCounts: { RELAY_BEACON: 5 },
    clientSeq: 2,
    issuedAt: 1000,
    sessionPrefix: "ai-runtime"
  });
};

describe("AI EXPAND price matches the runtime's", () => {
  const fullPrice = expandManpowerCostForFrontierCount(FRONTIER_TILES);
  const dominionPrice = expandManpowerPriceForPlayer({ domainIds: ["afc-dominion-4"] }, FRONTIER_TILES);

  it("prices a Dominion House's expand on half its frontier", () => {
    expect(fullPrice).toBe(50);
    expect(dominionPrice).toBe(expandManpowerCostForFrontierCount(FRONTIER_TILES / 2));
    expect(dominionPrice).toBeLessThan(fullPrice);
    expect(expandManpowerPriceForPlayer({}, FRONTIER_TILES)).toBe(fullPrice);
  });

  it("expands with Expansion Doctrine when manpower covers the discounted price but not the full one", () => {
    expect(plan(dominionPrice, ["afc-dominion-4"]).command).toMatchObject({ type: "EXPAND" });
  });

  it("does not expand without the discount at that same manpower", () => {
    expect(plan(dominionPrice).command?.type).not.toBe("EXPAND");
    expect(plan(fullPrice).command).toMatchObject({ type: "EXPAND" });
  });
});
