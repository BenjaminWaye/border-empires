import { describe, expect, it } from "vitest";

import {
  BORDER_OWNER_CACHE_MAX_AGE_MS,
  borderOwnerIdsForPlayer,
  createRecentAttackTracker,
  defenceThreatFor,
  hostileNeighboursFrom
} from "./ai-defence-threat.js";

describe("defence threat rule", () => {
  it("is threatened by a bordering hostile with more available manpower", () => {
    expect(defenceThreatFor({ ownAvailableManpower: 14, hostileNeighbours: [{ playerId: "human-1", availableManpower: 4_744 }], recentAttackerIds: [] }))
      .toEqual({ threatened: true, threatPlayerIds: ["human-1"] });
  });

  it("is calm beside a weaker hostile that hasn't attacked", () => {
    expect(defenceThreatFor({ ownAvailableManpower: 500, hostileNeighbours: [{ playerId: "human-1", availableManpower: 400 }], recentAttackerIds: [] }))
      .toEqual({ threatened: false, threatPlayerIds: [] });
  });

  it("is threatened by a weaker hostile that recently took a tile", () => {
    expect(defenceThreatFor({ ownAvailableManpower: 500, hostileNeighbours: [{ playerId: "human-1", availableManpower: 400 }], recentAttackerIds: ["human-1"] }).threatened).toBe(true);
  });

  it("ignores attacks by allies, truce partners and barbarians", () => {
    expect(defenceThreatFor({ ownAvailableManpower: 0, hostileNeighbours: [], recentAttackerIds: ["ally-1", "barbarian-1"], nonHostileIds: new Set(["ally-1"]) }).threatened).toBe(false);
  });
});

describe("hostileNeighboursFrom", () => {
  it("skips allies, truce partners, barbarians and non-players", () => {
    const manpower: Record<string, number> = { "human-1": 900, "ally-1": 5_000, "ai-2": 10 };
    expect(hostileNeighboursFrom({
      borderOwnerIds: ["ally-1", "barbarian-1", "ghost", "human-1", "ai-2"],
      nonHostileIds: new Set(["ally-1"]),
      availableManpowerOf: (id) => manpower[id]
    })).toEqual([{ playerId: "human-1", availableManpower: 900 }, { playerId: "ai-2", availableManpower: 10 }]);
  });
});

describe("borderOwnerIdsForPlayer", () => {
  const owners = new Map([["1,0", "ai-1"], ["2,0", "human-1"], ["0,1", "ai-1"], ["0,2", "human-2"]]);
  const scan = (world: object, nowMs: number, ownerAt = (key: string) => owners.get(key)) =>
    borderOwnerIdsForPlayer({ world, playerId: "ai-1", nowMs, territoryTileKeys: ["1,0", "0,1"], ownerAt });

  it("finds every other owner along garrisoned and frontier edges", () => {
    expect(scan({}, 0)).toEqual(["human-1", "human-2"]);
  });

  it("reuses the scan until the entry ages out", () => {
    const world = {};
    let lookups = 0;
    const counted = (key: string) => { lookups += 1; return owners.get(key); };
    scan(world, 0, counted);
    const afterFirst = lookups;
    scan(world, BORDER_OWNER_CACHE_MAX_AGE_MS - 1, counted);
    expect(lookups).toBe(afterFirst);
    scan(world, BORDER_OWNER_CACHE_MAX_AGE_MS, counted);
    expect(lookups).toBe(afterFirst * 2);
  });
});

describe("recent attack tracker", () => {
  it("forgets attackers after the window", () => {
    const tracker = createRecentAttackTracker({ windowMs: 1_000 });
    tracker.record("ai-1", "human-1", 0);
    expect(tracker.attackersOf("ai-1", 1_000)).toEqual(["human-1"]);
    expect(tracker.attackersOf("ai-1", 1_001)).toEqual([]);
    expect(tracker.size()).toBe(0);
  });

  it("caps defenders, pruning expired entries before evicting and counting evictions", () => {
    const tracker = createRecentAttackTracker({ windowMs: 1_000, maxDefenders: 2 });
    tracker.record("a", "x", 0);
    tracker.record("b", "x", 0);
    tracker.record("c", "x", 5_000);
    expect(tracker.size()).toBe(1);
    expect(tracker.evictions()).toBe(0);
    tracker.record("d", "x", 5_000);
    tracker.record("e", "x", 5_000);
    expect(tracker.size()).toBe(2);
    expect(tracker.evictions()).toBe(1);
    expect(tracker.attackersOf("c", 5_000)).toEqual([]);
  });
});
