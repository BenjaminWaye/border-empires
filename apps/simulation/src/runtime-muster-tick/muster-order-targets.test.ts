import { afcModuleFixtureTile } from "../runtime/runtime.test-helpers.js";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.MUSTER_SYSTEM_ENABLED = "true";
});

import { digHouse } from "./muster-order-targets.js";
import { SimulationRuntime } from "../runtime/runtime.js";
import type { RecoveredSimulationState } from "../event-recovery/event-recovery.js";
import { COMBAT_LOCK_MS, MUSTER_TRANSIT_MS_PER_TILE, type MusterState } from "@border-empires/shared";

type SeedTileInput = RecoveredSimulationState["tiles"][number];

const makePlayer = (id: string) => ({
  id,
  isAi: false,
  points: 10_000,
  manpower: 150,
  techIds: new Set<string>(),
  domainIds: new Set<string>(),
  mods: { attack: 1, defense: 1, income: 1, vision: 1 },
  techRootId: "rewrite-local",
  allies: new Set<string>()
});

// Flag at (50,50) with `amount` staged and the given orders, on a strip of own land (48..50, 50).
// East, one hop: player-2's SETTLED (51,50). West, three hops: (47,50), owned by `westOwner`, with
// player-2's town at (45,50) behind it when `town` is set.
const scenario = (orders: Partial<MusterState> & { mode: MusterState["mode"] }, options: { amount?: number; town?: boolean; hiddenTown?: boolean; westOwner?: string; westState?: "FRONTIER" | "SETTLED"; townOwner?: string; besieged?: boolean; spareFlag?: boolean; extraTiles?: SeedTileInput[] } = {}) => {
  const westOwner = options.westOwner ?? "player-2";
  const tiles: SeedTileInput[] = [
    { x: 50, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: options.amount ?? 30, updatedAt: 1_000, ...orders } },
    // A second, plain HOLD flag nearby that resolveMusterSource could pay a besieged flag's attacks from.
    { x: 49, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", ...(options.spareFlag ? { muster: { ownerId: "player-1", amount: 150, mode: "HOLD" as const, updatedAt: 1_000 } } : {}) },
    { x: 48, y: 50, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
    { x: 47, y: 50, terrain: "LAND", ownerId: westOwner, ownershipState: options.westState ?? "FRONTIER" },
    { x: 46, y: 50, terrain: "LAND", ownerId: westOwner, ownershipState: "SETTLED" },
    { x: 51, y: 50, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" },
    // A lookout of player-1's beside the town, off the flag's land: vision reaches one tile from owned land.
    ...(options.town && !options.hiddenTown ? [{ x: 44, y: 51, terrain: "LAND" as const, ownerId: "player-1", ownershipState: "SETTLED" as const }] : []),
    ...(options.extraTiles ?? []),
    ...(options.town ? [{ x: 45, y: 50, terrain: "LAND" as const, ownerId: options.townOwner ?? westOwner, ownershipState: "SETTLED" as const, town: { type: "MARKET" as const, populationTier: "TOWN" as const } }] : [])
  ];
  return new SimulationRuntime({
    now: () => 1_000,
    initialPlayers: new Map([
      ["player-1", makePlayer("player-1")],
      ["player-2", makePlayer("player-2")],
      ["player-3", makePlayer("player-3")]
    ]),
    initialState: { tiles: [afcModuleFixtureTile("player-1"), ...(tiles as SeedTileInput[])], activeLocks: options.besieged ? [siegeLock] : [] }
  });
};

// player-2 attacking the flag tile from (51,50), resolving long after the test's run.
const siegeLock = {
  commandId: "p2-siege",
  playerId: "player-2",
  actionType: "ATTACK" as const,
  originX: 51,
  originY: 50,
  targetX: 50,
  targetY: 50,
  originKey: "51,50",
  targetKey: "50,50",
  resolvesAt: 1_000 + COMBAT_LOCK_MS * 20
};

const run = async (runtime: SimulationRuntime) => {
  vi.useFakeTimers();
  const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0);
  try {
    runtime.tickMuster(1_000);
    await Promise.resolve();
    vi.advanceTimersByTime(COMBAT_LOCK_MS + MUSTER_TRANSIT_MS_PER_TILE * 4 + 100);
    const tiles = runtime.exportState().tiles;
    const at = (x: number) => tiles.find((t) => t.x === x && t.y === 50);
    return { west: at(47), east: at(51), muster: JSON.parse(at(50)?.musterJson ?? "{}") as MusterState };
  } finally {
    randomSpy.mockRestore();
    vi.useRealTimers();
  }
};

describe("flag orders", () => {
  it("plain ADVANCE saves up for the nearest tile (the control)", async () => {
    const { west, east } = await run(scenario({ mode: "ADVANCE" }, { town: true }));
    expect(west?.ownerId).toBe("player-2");
    expect(east?.ownerId).toBe("player-2");
  });

  it("Take towns pushes toward the enemy town it can see, past a nearer tile", async () => {
    const { west, east } = await run(scenario({ mode: "ADVANCE", focus: "TOWNS" }, { town: true }));
    expect(west?.ownerId).toBe("player-1");
    expect(east?.ownerId).toBe("player-2");
  });

  // Owner feedback 2026-12-08: towns are rarely in sight from the border, so a Take towns flag that
  // only waited for one did nothing. With none in sight it digs into the House's land to find one:
  // west (47,50) has player-2 land behind it, east (51,50) is a lone tile, so west goes first.
  it("Take towns with no enemy town in sight digs into the House's land, deepest tile first", async () => {
    const { west, east, muster } = await run(scenario({ mode: "ADVANCE", focus: "TOWNS" }));
    expect(west?.ownerId).toBe("player-1");
    expect(east?.ownerId).toBe("player-2");
    expect(muster.noTargetInRange).toBeFalsy();
  });

  // Review of this change: the dug House was re-chosen on every search, so the flag could flip to a
  // second House (a second war) as tile counts shifted. It is now pinned on the flag.
  it("Take towns records the House it digs into on the flag", async () => {
    const { west, muster } = await run(scenario({ mode: "ADVANCE", focus: "TOWNS" }));
    expect(west?.ownerId).toBe("player-1");
    expect(muster.focusOwnerId).toBe("player-2");
  });

  it("Take towns keeps digging into its pinned House, even when another has more land in sight", async () => {
    // player-2 has three tiles touching your land east, player-3 one west; the flag is pinned on player-3.
    const east = (y: number): SeedTileInput => ({ x: 51, y, terrain: "LAND", ownerId: "player-2", ownershipState: "SETTLED" });
    const options = { westOwner: "player-3", extraTiles: [east(49), east(51)] };
    const unpinned = await run(scenario({ mode: "ADVANCE", focus: "TOWNS" }, options));
    expect(unpinned.west?.ownerId).toBe("player-3");
    const pinned = await run(scenario({ mode: "ADVANCE", focus: "TOWNS", focusOwnerId: "player-3" }, options));
    expect(pinned.west?.ownerId).toBe("player-1");
    expect(pinned.east?.ownerId).toBe("player-2");
  });

  // Final review of #3241: a flag pinned on a House whose land no longer touched yours (its last land across
  // water) found no route, gave up its order and said nothing was left, with another House at the border.
  it("Take towns digs into a House at the border once its pinned House's land no longer touches yours", () => {
    const hostile = (id: string | undefined): boolean => id === "player-2" || id === "player-3";
    const front = new Map([["player-2", 3]]);
    const seen = new Map([["player-2", 3], ["player-3", 2]]);
    expect(digHouse("player-3", { front, seen }, hostile)).toBe("player-2");
    // While no House touches your land, the flag keeps crossing open land to its pinned House.
    expect(digHouse("player-3", { front: new Map(), seen }, hostile)).toBe("player-3");
    // And it keeps the pinned House while that one touches your land, whoever has more.
    expect(digHouse("player-3", { front: new Map([["player-2", 3], ["player-3", 1]]), seen }, hostile)).toBe("player-3");
  });

  it("Take towns ignores a town hidden in the fog, and digs for it instead of heading for it", async () => {
    // The hidden town is player-2's like the rest, so the dig still picks the deepest tile, (47,50).
    const { west, east } = await run(scenario({ mode: "ADVANCE", focus: "TOWNS" }, { town: true, hiddenTown: true }));
    expect(west?.ownerId).toBe("player-1");
    expect(east?.ownerId).toBe("player-2");
  });

  it("Inflict losses attacks only the named House", async () => {
    const { west, east } = await run(scenario({ mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "player-3" }, { westOwner: "player-3" }));
    expect(west?.ownerId).toBe("player-1");
    expect(east?.ownerId).toBe("player-2");
  });

  it("Inflict losses on a House with nothing in reach attacks no one", async () => {
    const { west, east } = await run(scenario({ mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "player-3" }));
    expect(west?.ownerId).toBe("player-2");
    expect(east?.ownerId).toBe("player-2");
  });

  // Owner feedback 2026-12-08: an Inflict losses flag whose House didn't touch its border sat on "No
  // target within range". It now expands across neutral land toward that House's land in sight.
  it("Inflict losses closes the distance toward the named House across neutral land", async () => {
    const tiles: SeedTileInput[] = [
      { x: 50, y: 60, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED", muster: { ownerId: "player-1", amount: 100, updatedAt: 1_000, mode: "ADVANCE", focus: "LOSSES", focusOwnerId: "player-3" } },
      { x: 51, y: 60, terrain: "LAND" },
      { x: 52, y: 60, terrain: "LAND", ownerId: "player-3", ownershipState: "FRONTIER" },
      // A lookout beside player-3's tile so the player can see it.
      { x: 53, y: 61, terrain: "LAND", ownerId: "player-1", ownershipState: "SETTLED" },
      // player-2's land just as close, which the order must not head for.
      { x: 49, y: 60, terrain: "LAND" },
      { x: 48, y: 60, terrain: "LAND", ownerId: "player-2", ownershipState: "FRONTIER" }
    ];
    const runtime = new SimulationRuntime({
      now: () => 1_000,
      initialPlayers: new Map([["player-1", makePlayer("player-1")], ["player-2", makePlayer("player-2")], ["player-3", makePlayer("player-3")]]),
      initialState: { tiles: [afcModuleFixtureTile("player-1"), ...tiles], activeLocks: [] }
    });
    await run(runtime);
    const after = runtime.exportState().tiles;
    expect(after.find((t) => t.x === 51 && t.y === 60)?.ownerId).toBe("player-1");
    expect(after.find((t) => t.x === 49 && t.y === 60)?.ownerId).toBeUndefined();
  });

  it("Hold the border retakes enemy frontier within its reach, but never settled land", async () => {
    const near = await run(scenario({ mode: "HOLD", focus: "BORDER" }, { amount: 100 }));
    expect(near.west?.ownerId).toBe("player-1");
    expect(near.east?.ownerId).toBe("player-2");
    const settled = await run(scenario({ mode: "HOLD", focus: "BORDER" }, { amount: 100, westState: "SETTLED" }));
    expect(settled.west?.ownerId).toBe("player-2");
    expect(settled.east?.ownerId).toBe("player-2");
  });

  // Review of the flag-orders PR: Take towns opened a war with whichever House stood between the flag and the town.
  it("Take towns attacks only the town's owner, not another House in the way", async () => {
    const { west } = await run(scenario({ mode: "ADVANCE", focus: "TOWNS" }, { town: true, westOwner: "player-3", townOwner: "player-2" }));
    expect(west?.ownerId).toBe("player-3");
  });

  // Review of the flag-orders PR: HOLD is legal under siege, so Hold the border fired from a pinned flag.
  // Every tick path (sweep, watched flag, after SET_MUSTER) goes through maybeAdvanceFire, and a spare flag nearby could pay.
  it("Hold the border attacks nothing while the flag is under siege, even with another flag that could pay", async () => {
    const { west } = await run(scenario({ mode: "HOLD", focus: "BORDER" }, { amount: 100, besieged: true, spareFlag: true }));
    expect(west?.ownerId).toBe("player-2");
  });

  it("a plain HOLD flag still only stages", async () => {
    const { west, east } = await run(scenario({ mode: "HOLD" }, { amount: 100 }));
    expect(west?.ownerId).toBe("player-2");
    expect(east?.ownerId).toBe("player-2");
  });

  it("stages no more than the spending limit set with its orders", () => {
    const limited = scenario({ mode: "HOLD", spendCap: 20 }, { amount: 0 });
    limited.tickMuster(10 * 60_000);
    const muster = JSON.parse(limited.exportState().tiles.find((t) => t.x === 50 && t.y === 50)?.musterJson ?? "{}") as MusterState;
    expect(muster.amount).toBeGreaterThan(0);
    expect(muster.amount).toBeLessThanOrEqual(20);
  });

  // Review of the flag-orders PR: the limit is kept through a march, so the refill must ignore it while marching.
  it("refills a marching flag past its spending limit, toward its cap", () => {
    const marching = scenario({ mode: "MARCH", targetX: 51, targetY: 50, spendCap: 20 }, { amount: 0 });
    marching.tickMuster(10 * 60_000);
    const muster = JSON.parse(marching.exportState().tiles.find((t) => t.x === 50 && t.y === 50)?.musterJson ?? "{}") as MusterState;
    expect(muster.amount).toBeGreaterThan(20);
  });
});
