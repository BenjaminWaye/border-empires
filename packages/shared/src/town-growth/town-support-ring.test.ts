import { afterEach, describe, expect, it, vi } from "vitest";
import { WORLD_HEIGHT, WORLD_WIDTH } from "../config.js";
import { supportRingCandidates, townHasCensusHallDiscount, wideSupportRingScanRadiusFor } from "./town-support-ring.js";

type WideRingTestTile = { x: number; y: number; ownerId?: string; town?: { populationTier: string } };
const wideRingTownOwner = (tile: WideRingTestTile): string | undefined =>
  tile.town?.populationTier === "GREAT_CITY" || tile.town?.populationTier === "METROPOLIS" ? tile.ownerId : undefined;

describe("supportRingCandidates", () => {
  it("returns all 8 neighbors at radius 1, excluding the center", () => {
    const tiles = new Map<string, { x: number; y: number }>();
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        tiles.set(`${10 + dx},${10 + dy}`, { x: 10 + dx, y: 10 + dy });
      }
    }

    const result = supportRingCandidates(tiles, 10, 10, 1);

    expect(result).toHaveLength(8);
    expect(result.some((c) => c.dx === 0 && c.dy === 0)).toBe(false);
  });

  it("returns all 24 candidates at radius 2", () => {
    const tiles = new Map<string, { x: number; y: number }>();
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        tiles.set(`${10 + dx},${10 + dy}`, { x: 10 + dx, y: 10 + dy });
      }
    }

    const result = supportRingCandidates(tiles, 10, 10, 2);

    expect(result).toHaveLength(24);
  });

  it("skips a candidate coordinate with no tile in the map", () => {
    const tiles = new Map<string, { x: number; y: number }>([["11,10", { x: 11, y: 10 }]]);

    const result = supportRingCandidates(tiles, 10, 10, 1);

    expect(result).toHaveLength(1);
    expect(result[0]!.tile).toEqual({ x: 11, y: 10 });
  });

  // REGRESSION (2026-09-10): this is the exact bug class this consolidation
  // is meant to make structurally impossible -- a hand-rolled scan using a
  // raw (non-wrapped) neighbor key silently missing a tile right at a world
  // edge. supportRingCandidates wraps by construction.
  it("wraps at the map's x edge", () => {
    const farTile = { x: WORLD_WIDTH - 1, y: 20 };
    const tiles = new Map<string, { x: number; y: number }>([[`${WORLD_WIDTH - 1},20`, farTile]]);

    // One tile west of x=0 wraps to WORLD_WIDTH - 1.
    const result = supportRingCandidates(tiles, 0, 20, 1);

    expect(result).toHaveLength(1);
    expect(result[0]!.tile).toBe(farTile);
    expect(result[0]!.dx).toBe(-1);
  });

  it("wraps at the map's y edge", () => {
    const farTile = { x: 20, y: WORLD_HEIGHT - 1 };
    const tiles = new Map<string, { x: number; y: number }>([[`20,${WORLD_HEIGHT - 1}`, farTile]]);

    const result = supportRingCandidates(tiles, 20, 0, 1);

    expect(result).toHaveLength(1);
    expect(result[0]!.tile).toBe(farTile);
    expect(result[0]!.dy).toBe(-1);
  });

  it("returns an empty array when radius is 0 (no self-candidate)", () => {
    const tiles = new Map<string, { x: number; y: number }>([["10,10", { x: 10, y: 10 }]]);
    expect(supportRingCandidates(tiles, 10, 10, 0)).toHaveLength(0);
  });
});

// REGRESSION (2026-09-12 prod incident): the old playerHasWideSupportRingTown
// gate asked "does this player own a wide-ring town ANYWHERE" and widened
// EVERY support-tile scan for that player once true -- including candidates
// nowhere near the actual town. One large empire's frontier-eligibility
// rebuild made 6650 such oversized scans in a single call, stacking into the
// event-loop stalls that caused the incident. wideSupportRingScanRadiusFor
// replaces it with a proximity-scoped check: only candidates actually near a
// wide-ring town get the wider scan.
describe("wideSupportRingScanRadiusFor", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns radius 1 for a candidate far from the player's GREAT_CITY town, even though the player owns one", () => {
    const greatCity: WideRingTestTile = { x: 10, y: 10, ownerId: "player-1", town: { populationTier: "GREAT_CITY" } };
    const tiles = new Map<string, WideRingTestTile>([["10,10", greatCity]]);

    // Far away from the town -- this is the shape of the incident: a huge
    // frontier, most of it nowhere near the one Great City the player owns.
    expect(wideSupportRingScanRadiusFor(tiles, "player-1", 200, 200, wideRingTownOwner)).toBe(1);
  });

  it("returns radius 2 for a candidate within range of the player's GREAT_CITY town", () => {
    const greatCity: WideRingTestTile = { x: 10, y: 10, ownerId: "player-1", town: { populationTier: "GREAT_CITY" } };
    const tiles = new Map<string, WideRingTestTile>([["10,10", greatCity]]);

    expect(wideSupportRingScanRadiusFor(tiles, "player-1", 12, 10, wideRingTownOwner)).toBe(2);
  });

  it("returns radius 1 for a player who owns no wide-ring town at all", () => {
    const cityTile: WideRingTestTile = { x: 10, y: 10, ownerId: "player-1", town: { populationTier: "CITY" } };
    const tiles = new Map<string, WideRingTestTile>([["10,10", cityTile]]);

    expect(wideSupportRingScanRadiusFor(tiles, "player-1", 10, 10, wideRingTownOwner)).toBe(1);
  });

  it("accounts for world wrap when measuring distance to the wide-ring town", () => {
    const greatCity: WideRingTestTile = { x: 0, y: 20, ownerId: "player-1", town: { populationTier: "GREAT_CITY" } };
    const tiles = new Map<string, WideRingTestTile>([["0,20", greatCity]]);

    // Two tiles west of x=0 wraps around to WORLD_WIDTH - 2, distance 2.
    expect(wideSupportRingScanRadiusFor(tiles, "player-1", WORLD_WIDTH - 2, 20, wideRingTownOwner)).toBe(2);
  });

  // REGRESSION: the position list is memoized against the live tiles map,
  // which (in the simulation) is a single object mutated in place for the
  // runtime's entire uptime, never reassigned -- so a zero-TTL cache would
  // compute "does this player own a wide-ring town" once and never again,
  // permanently missing a Great City the player upgrades to AFTER their
  // first check that process's lifetime. Verifies the TTL actually expires
  // and picks up a town that didn't exist on the first call.
  it("picks up a newly-upgraded Great City after the position cache's TTL expires", () => {
    vi.useFakeTimers();
    const cityTile: WideRingTestTile = { x: 10, y: 10, ownerId: "player-1", town: { populationTier: "CITY" } };
    const tiles = new Map<string, WideRingTestTile>([["10,10", cityTile]]);

    expect(wideSupportRingScanRadiusFor(tiles, "player-1", 12, 10, wideRingTownOwner)).toBe(1);

    // Same tile, same Map object (mirroring the simulation's persistent
    // this.state.tiles), now upgraded to GREAT_CITY.
    tiles.set("10,10", { ...cityTile, town: { populationTier: "GREAT_CITY" } });

    // Still within the TTL window: cached "no wide-ring town" answer holds.
    expect(wideSupportRingScanRadiusFor(tiles, "player-1", 12, 10, wideRingTownOwner)).toBe(1);

    vi.advanceTimersByTime(60_001);

    // Past the TTL: rescans and picks up the upgrade.
    expect(wideSupportRingScanRadiusFor(tiles, "player-1", 12, 10, wideRingTownOwner)).toBe(2);
  });
});

describe("wideSupportRingScanRadiusFor shares one world scan across players", () => {
  // Regression (bug report d96e99f7, 2026-12-14): the scan ran once per
  // player each minute, and the 60s population tick hit every stale entry at
  // once (~0.8s on prod).
  it("scans the world once for every player, not once per player", () => {
    const tiles = new Map<string, WideRingTestTile>([
      ["10,10", { x: 10, y: 10, ownerId: "player-1", town: { populationTier: "GREAT_CITY" } }],
      ["50,50", { x: 50, y: 50, ownerId: "player-2", town: { populationTier: "METROPOLIS" } }],
      ["90,90", { x: 90, y: 90, ownerId: "player-3" }]
    ]);
    let reads = 0;
    const counted = (tile: WideRingTestTile): string | undefined => {
      reads += 1;
      return wideRingTownOwner(tile);
    };
    expect(wideSupportRingScanRadiusFor(tiles, "player-1", 12, 10, counted)).toBe(2);
    expect(wideSupportRingScanRadiusFor(tiles, "player-2", 52, 50, counted)).toBe(2);
    expect(wideSupportRingScanRadiusFor(tiles, "player-2", 12, 10, counted)).toBe(1);
    expect(wideSupportRingScanRadiusFor(tiles, "player-3", 90, 90, counted)).toBe(1);
    expect(reads).toBe(tiles.size);
  });
});

describe("support ring radius by tier", () => {
  // Owner call 2026-11-23 (Playtest Run 4): a full Town had spare food and nothing left to build on, so the
  // second ring of plots comes at City, not Great City.
  it("gives City and up the second ring", async () => {
    const { hasWideSupportRing, supportRingRadiusForTier } = await import("./town-growth.js");
    expect(["SETTLEMENT", "TOWN", "CITY", "GREAT_CITY", "METROPOLIS"].map(supportRingRadiusForTier)).toEqual([1, 1, 2, 2, 2]);
    expect(hasWideSupportRing("CITY")).toBe(true);
    expect(hasWideSupportRing("TOWN")).toBe(false);
  });
});

// Review of PR 3356: the sim's quote counted a Census Hall on the town tile, its charge didn't.
describe("townHasCensusHallDiscount", () => {
  type T = { x: number; y: number; hall?: boolean };
  const tiles = (list: T[]): Map<string, T> => new Map(list.map((t) => [`${t.x},${t.y}`, t]));
  it("counts a hall on a ring tile and never on the town tile", () => {
    expect(townHasCensusHallDiscount(tiles([{ x: 5, y: 5, hall: true }]), 5, 5, "TOWN", (t) => Boolean(t.hall))).toBe(false);
    expect(townHasCensusHallDiscount(tiles([{ x: 5, y: 5 }, { x: 6, y: 5, hall: true }]), 5, 5, "TOWN", (t) => Boolean(t.hall))).toBe(true);
  });
  it("reaches as far as the town's tier ring", () => {
    const list = tiles([{ x: 5, y: 5 }, { x: 7, y: 5, hall: true }]);
    expect(townHasCensusHallDiscount(list, 5, 5, "TOWN", (t) => Boolean(t.hall))).toBe(false);
    expect(townHasCensusHallDiscount(list, 5, 5, "CITY", (t) => Boolean(t.hall))).toBe(true);
  });
});
