/**
 * Regression: House Emberwick (production ai-4) sat on WAIT from 2026-12-26 to
 * 2027-01-01 with a full 9,046 manpower. All land in its reach was taken and no
 * rival touched it, but House Pellbrook stood three unclaimed tiles away, just
 * past that reach. The planner reach-gated every claim, so it never met a rival.
 */
import { describe, expect, it } from "vitest";
import { EXPAND_MANPOWER_COST, WORLD_HEIGHT, WORLD_WIDTH, wrapX, wrapY } from "@border-empires/shared";

import { planAutomationCommand } from "./automation-command-planner.js";
import { createAutomationNoopDiagnostic } from "./automation-command-planner-types.js";
import type { AutomationPlannerInput, AutomationPlannerResult, AutomationPlannerTile } from "./automation-command-planner-types.js";
import { actionAdmissionKey } from "./ai-rejection-cooldown.js";
import { REACH_STRIP_MAX_TILES, REACH_STRIP_SPACING, withReachStripClaim } from "./reach-strip-claim.js";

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

/** The same House on open land, 12 tiles of it on every side. */
const buildOpenLand = (): Input => {
  const input = buildIsland(0, null);
  const tiles = input.tilesByKey as Map<string, AutomationPlannerTile>;
  for (let y = -2; y <= 32; y += 1) {
    for (let x = -2; x <= 32; x += 1) {
      const [wx, wy] = [wrapX(x, WORLD_WIDTH), wrapY(y, WORLD_HEIGHT)];
      if (!tiles.get(`${wx},${wy}`)?.ownerId) tiles.set(`${wx},${wy}`, { x: wx, y: wy, terrain: "LAND" });
    }
  }
  return input;
};

/** Only the strip rule, after a settled wait: for maps too large to run the whole planner on. */
const stripRuleOnly = (input: Input): AutomationPlannerResult =>
  withReachStripClaim(input, { diagnostic: { ...createAutomationNoopDiagnostic("ai-1", "ai-runtime", "WAIT_BEACON_UNAFFORDABLE"), utilityWinner: "WAIT" } }, { canExpand: true, spendableManpower: input.manpower });

/** Plans, applies each EXPAND to the map, and returns the tiles claimed until the planner stops claiming. */
const claimUntilDone = (input: Input, plan: (input: Input) => AutomationPlannerResult = planAutomationCommand): string[] => {
  const tiles = input.tilesByKey as Map<string, AutomationPlannerTile>;
  const claimed: string[] = [];
  let ownedTiles = [...input.ownedTiles];
  for (let i = 0; i < 200; i += 1) {
    const { command } = plan({ ...input, ownedTiles, frontierTiles: ownedTiles.filter((tile) => tile.ownershipState === "FRONTIER") });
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
  it("walks across three unclaimed tiles to a rival, then arms against it", () => {
    const input = buildIsland(3);
    expect(claimUntilDone(input)).toEqual(["21,15", "22,15", "23,15"]);
    const ownedTiles = [...input.tilesByKey.values()].filter((tile) => tile.ownerId === "ai-1");
    const { command } = planAutomationCommand({ ...input, ownedTiles, frontierTiles: ownedTiles.filter((tile) => tile.ownershipState === "FRONTIER") });
    expect(["ATTACK", "SET_MUSTER"]).toContain(command?.type);
  });

  it("sends out a few separate strips on open land instead of ringing the House", () => {
    const claimed = claimUntilDone(buildOpenLand()).map((key) => key.split(",").map(Number) as [number, number]);
    const past = claimed.map(([x, y]) => Math.max(10 - x, x - 20, 10 - y, y - 20));
    // Each claim is one further out than the last, or starts a new strip.
    past.forEach((distance, i) => expect(distance === 1 || distance === past[i - 1]! + 1).toBe(true));
    const ends = claimed.filter((_, i) => past[i] === REACH_STRIP_MAX_TILES);
    expect(ends.length).toBeGreaterThan(1);
    expect(claimed).toHaveLength(ends.length * REACH_STRIP_MAX_TILES);
    ends.forEach(([ax, ay], i) => ends.slice(0, i).forEach(([bx, by]) => expect(Math.max(Math.abs(ax - bx), Math.abs(ay - by))).toBeGreaterThanOrEqual(REACH_STRIP_SPACING - 1)));
  });

  const landTile = (x: number, y: number, ownerId?: string): AutomationPlannerTile => ({ x, y, terrain: "LAND", ...(ownerId ? { ownerId, ownershipState: "FRONTIER" as const } : {}) });
  const put = (input: Input, ...tiles: AutomationPlannerTile[]): Input => {
    for (const tile of tiles) (input.tilesByKey as Map<string, AutomationPlannerTile>).set(`${tile.x},${tile.y}`, tile);
    const ownedTiles = [...input.tilesByKey.values()].filter((tile) => tile.ownerId === "ai-1");
    return { ...input, ownedTiles, frontierTiles: ownedTiles.filter((tile) => tile.ownershipState === "FRONTIER") };
  };
  const meetsRival = (input: Input, plan?: (input: Input) => AutomationPlannerResult): boolean => {
    claimUntilDone(input, plan);
    const tiles = [...input.tilesByKey.values()];
    const rivals = tiles.filter((tile) => tile.ownerId === "ai-2");
    return tiles.some((tile) => tile.ownerId === "ai-1" && rivals.some((rival) => Math.max(Math.abs(rival.x - tile.x), Math.abs(rival.y - tile.y)) <= 1));
  };

  it.each(["east", "south"])("finds a rival off the middle of a large House's %s side", (side) => {
    const input = buildIsland(0, null);
    const tiles = input.tilesByKey as Map<string, AutomationPlannerTile>;
    tiles.clear();
    for (let y = 100; y <= 180; y += 1) {
      for (let x = 100; x <= 180; x += 1) {
        const own = x >= 111 && x <= 169 && y >= 111 && y <= 169;
        const [out, along] = side === "east" ? [x, y] : [y, x];
        tiles.set(`${x},${y}`, landTile(x, y, own ? "ai-1" : out >= 173 && along >= 134 && along <= 146 ? "ai-2" : undefined));
      }
    }
    const reachLookup = { isInReach: (_playerId: string, x: number, y: number) => x >= 111 && x <= 169 && y >= 111 && y <= 169 };
    expect(meetsRival(put({ ...input, reachLookup }), stripRuleOnly)).toBe(true);
  });

  it("crosses a plot left unclaimed in reach, and isn't held up by plots elsewhere", () => {
    const input = buildIsland(4);
    const isInReach = input.reachLookup!.isInReach;
    const reachLookup = { isInReach: (playerId: string, x: number, y: number) => isInReach(playerId, x, y) || (x === 21 && y === 15) || x === 9 };
    expect(meetsRival(put({ ...input, reachLookup }, landTile(9, 11), landTile(9, 13)))).toBe(true);
  });

  it("isn't held up by land it already holds past reach", () => {
    const west = Array.from({ length: 33 }, (_, i) => landTile(7 + Math.floor(i / 11), 10 + (i % 11), "ai-1"));
    expect(meetsRival(put(buildIsland(3), ...west, landTile(21, 12, "ai-1")))).toBe(true);
  });

  it("takes the way that leads somewhere, not a dead end beside it", () => {
    // A fork: two tiles north-east end in the sea, the bridge goes on. And a stub three rows up.
    expect(meetsRival(put(buildIsland(4), landTile(22, 14), landTile(21, 12)))).toBe(true);
  });

  it("follows a bridge that runs level with the border for a step", () => {
    expect(meetsRival(put(buildIsland(0, null), landTile(21, 15), landTile(22, 15), landTile(22, 16), landTile(22, 17), landTile(23, 18, "ai-2")))).toBe(true);
  });

  it("uses up the land in reach first", () => {
    const input = buildOpenLand();
    const inReach = input.reachLookup!.isInReach;
    const reachLookup = { isInReach: (playerId: string, x: number, y: number) => inReach(playerId, x, y) || (x === 9 && y >= 10 && y <= 20) };
    expect(planAutomationCommand({ ...input, reachLookup }).diagnostic.reachStripClaim).toBeUndefined();
    // The same when that land lies outside the planner's current focus.
    expect(planAutomationCommand({ ...input, reachLookup, spatialFocusFront: new Set(["20,15"]) }).diagnostic.reachStripClaim).toBeUndefined();
  });

  it("waits while a build slot is busy or a refused action is cooling down", () => {
    expect(planAutomationCommand({ ...buildIsland(3), activeDevelopmentProcessCount: 3 }).diagnostic.reachStripClaim).toBeUndefined();
    expect(planAutomationCommand({ ...buildIsland(3), decisionCooldowns: { BUILD_ECONOMY: true } }).diagnostic.reachStripClaim).toBeUndefined();
  });

  it("stays put while a dock link already reaches another House", () => {
    const input = buildIsland(3);
    const tiles = input.tilesByKey as Map<string, AutomationPlannerTile>;
    Object.assign(tiles.get("10,10")!, { dockId: "dock-a" });
    tiles.set("35,15", { x: 35, y: 15, terrain: "LAND", ownerId: "ai-3", ownershipState: "FRONTIER", dockId: "dock-b" });
    const dockLinksByDockTileKey = new Map([["10,10", ["35,15"]]]);
    const plan = (focus?: Set<string>) =>
      planAutomationCommand({ ...input, dockLinksByDockTileKey, nonHostilePlayerIds: new Set(["ai-3"]), ...(focus ? { spatialFocusFront: focus } : {}) });
    expect(plan().diagnostic.reachStripClaim).toBeUndefined();
    expect(plan(new Set(["20,15"])).diagnostic.reachStripClaim).toBeUndefined();
  });

  // Empty land costs 10 manpower everywhere (owner 2026-12-31), however far the House's nearest town or AFC is.
  it("pays the flat price at any distance, and waits when it can't", () => {
    const claimFrom = (y: number, spendableManpower: number) => {
      const input = { ...buildIsland(3), expandPriceAnchors: [{ x: 15, y }] as unknown as NonNullable<Input["expandPriceAnchors"]> };
      // Under half a pool the House only waits, which is the result the claim starts from.
      const waiting = planAutomationCommand({ ...input, manpower: 100 });
      return withReachStripClaim(input, waiting, { canExpand: true, spendableManpower }).diagnostic.reachStripClaim;
    };
    expect([claimFrom(15, EXPAND_MANPOWER_COST), claimFrom(200, EXPAND_MANPOWER_COST)]).toEqual(["21,15", "21,15"]);
    expect(claimFrom(15, EXPAND_MANPOWER_COST - 1)).toBeUndefined();
  });

  it("reports the claim in the decision diagnostic", () => {
    const { diagnostic } = planAutomationCommand(buildIsland(3));
    expect(diagnostic).toMatchObject({ utilityWinner: "WAIT", reachStripClaim: "21,15" });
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
    const input = buildIsland(3);
    const refused = planAutomationCommand(input).command!;
    const blockedActionKeys = new Map([[actionAdmissionKey(refused), "EXPAND_TARGET_OWNED"]]);
    expect(planAutomationCommand({ ...input, blockedActionKeys }).command).toBeUndefined();
  });
});
