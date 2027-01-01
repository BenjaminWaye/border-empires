/**
 * Regression: House Emberwick (production ai-4) sat on WAIT from 2026-12-26 to
 * 2027-01-01 with a full 9,046 manpower. All land in its reach was taken and no
 * rival touched it, but House Pellbrook stood three unclaimed tiles away, just
 * past that reach. The planner reach-gated every claim, so it never met a rival.
 */
import { describe, expect, it } from "vitest";

import { planAutomationCommand } from "./automation-command-planner.js";
import type { AutomationPlannerInput, AutomationPlannerTile } from "./automation-command-planner-types.js";
import { actionAdmissionKey } from "./ai-rejection-cooldown.js";
import { REACH_STRIP_MAX_TILES } from "./reach-strip-claim.js";

type Input = AutomationPlannerInput<AutomationPlannerTile>;

/** An 11x11 island owned by ai-1, all in reach, with a one-tile-wide land bridge of `gap` unclaimed tiles running east from (20,15). `rivalId` holds the land behind it. */
const buildIsland = (gap: number, rivalId: string | null = "ai-2"): Input => {
  const tilesByKey = new Map<string, AutomationPlannerTile>();
  for (let y = 9; y <= 21; y += 1) for (let x = 9; x <= 40; x += 1) tilesByKey.set(`${x},${y}`, { x, y, terrain: "SEA" });
  const reach = new Set<string>();
  const ownedTiles: AutomationPlannerTile[] = [];
  for (let y = 10; y <= 20; y += 1) {
    for (let x = 10; x <= 20; x += 1) {
      const tile: AutomationPlannerTile = { x, y, terrain: "LAND", ownerId: "ai-1", ownershipState: x === 15 && y === 15 ? "SETTLED" : "FRONTIER" };
      tilesByKey.set(`${x},${y}`, tile);
      reach.add(`${x},${y}`);
      ownedTiles.push(tile);
    }
  }
  for (let step = 1; step <= gap; step += 1) tilesByKey.set(`${20 + step},15`, { x: 20 + step, y: 15, terrain: "LAND" });
  if (rivalId) tilesByKey.set(`${21 + gap},15`, { x: 21 + gap, y: 15, terrain: "LAND", ownerId: rivalId, ownershipState: "FRONTIER" });
  return {
    playerId: "ai-1",
    points: 500,
    manpower: 3_400,
    manpowerCapacity: 3_400,
    hasActiveLock: false,
    activeDevelopmentProcessCount: 0,
    frontierTiles: ownedTiles.filter((tile) => tile.ownershipState === "FRONTIER"),
    hotFrontierTiles: [],
    ownedTiles,
    tilesByKey,
    reachLookup: { isInReach: (_playerId, x, y) => reach.has(`${x},${y}`) },
    settledTileCount: 1,
    townCount: 0,
    // Emberwick's state: FOOD full and past the free beacons, so no beacon and no FOOD-using building.
    ownedStructureCounts: { RELAY_BEACON: 5 },
    slotSupplyByResource: { FOOD: 8 },
    slotDemandByResource: { FOOD: 8 },
    clientSeq: 7,
    issuedAt: 1_000,
    sessionPrefix: "ai-runtime"
  };
};

/** Plans, applies each EXPAND to the map, and returns the tiles claimed until the planner stops claiming. */
const claimUntilDone = (input: Input): string[] => {
  const tiles = input.tilesByKey as Map<string, AutomationPlannerTile>;
  const claimed: string[] = [];
  let ownedTiles = [...input.ownedTiles];
  for (let i = 0; i < 40; i += 1) {
    const { command } = planAutomationCommand({ ...input, ownedTiles, frontierTiles: ownedTiles.filter((tile) => tile.ownershipState === "FRONTIER") });
    if (command?.type !== "EXPAND") return claimed;
    const { toX, toY } = JSON.parse(command.payloadJson) as { toX: number; toY: number };
    const tile: AutomationPlannerTile = { x: toX, y: toY, terrain: "LAND", ownerId: "ai-1", ownershipState: "FRONTIER" };
    tiles.set(`${toX},${toY}`, tile);
    ownedTiles = [...ownedTiles, tile];
    claimed.push(`${toX},${toY}`);
  }
  return claimed;
};

describe("reach strip claim", () => {
  it("walks across three unclaimed tiles to a rival, then stops claiming", () => {
    expect(claimUntilDone(buildIsland(3))).toEqual(["21,15", "22,15", "23,15"]);
  });

  it("reports the claim in the decision diagnostic", () => {
    const { diagnostic } = planAutomationCommand(buildIsland(3));
    expect(diagnostic).toMatchObject({ utilityWinner: "EXPAND", reachStripClaim: "21,15" });
    expect(diagnostic.noCommandReason).toBeUndefined();
  });

  it("gives up after the longest allowed strip when no rival turns up", () => {
    expect(claimUntilDone(buildIsland(12, null))).toHaveLength(REACH_STRIP_MAX_TILES);
  });

  it("doesn't use who owns land it can't see: the first claim is the same with and without a rival", () => {
    const withRival = planAutomationCommand(buildIsland(1)).command;
    const unclaimed = buildIsland(2, null);
    expect(withRival?.payloadJson).toBe(planAutomationCommand(unclaimed).command?.payloadJson);
  });

  it("leaves a dead-end nook alone", () => {
    expect(claimUntilDone(buildIsland(1, null))).toEqual([]);
  });

  it("finishes the strip already started before opening another", () => {
    const input = buildIsland(3);
    const tiles = input.tilesByKey as Map<string, AutomationPlannerTile>;
    for (const x of [9, 8, 7]) tiles.set(`${x},12`, { x, y: 12, terrain: "LAND" });
    const claimed = claimUntilDone(input);
    const first = claimed[0]!.endsWith(",12") ? 12 : 15;
    expect(claimed.slice(0, 2).every((key) => key.endsWith(`,${first}`))).toBe(true);
  });

  it.each(["ai-2", "ai-3"])("stays put while another House (%s) already touches its land", (ownerId) => {
    const input = buildIsland(3);
    const tiles = input.tilesByKey as Map<string, AutomationPlannerTile>;
    tiles.set("9,10", { x: 9, y: 10, terrain: "LAND", ownerId, ownershipState: "FRONTIER" });
    expect(planAutomationCommand({ ...input, nonHostilePlayerIds: new Set(["ai-3"]) }).command?.type).not.toBe("EXPAND");
  });

  it("only spends a pool that is at least half full", () => {
    expect(planAutomationCommand({ ...buildIsland(3), manpower: 1_600 }).command).toBeUndefined();
  });

  it("skips a claim the server just refused", () => {
    const input = { ...buildIsland(3), blockedActionKeys: new Map<string, string>() };
    const refused = planAutomationCommand(input).command!;
    const key = actionAdmissionKey(refused);
    expect(planAutomationCommand({ ...input, blockedActionKeys: new Map([[key, "LOCKED"]]) }).command).not.toMatchObject({ payloadJson: refused.payloadJson });
  });
});
