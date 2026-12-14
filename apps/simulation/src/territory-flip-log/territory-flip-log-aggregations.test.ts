import { describe, expect, it } from "vitest";

import type { TerritoryFlip } from "./territory-flip-log.js";
import {
  alliancePairKeySet,
  computeBiggestSwing24h,
  computeFrontlineHotspots,
  computeTerritoryMomentum,
  computeWars
} from "./territory-flip-log-aggregations.js";

const flip = (overrides: Partial<TerritoryFlip>): TerritoryFlip => ({
  tileId: "t-1",
  x: 1,
  y: 1,
  fromOwner: undefined,
  toOwner: undefined,
  at: 1_000,
  ...overrides
});

describe("computeWars", () => {
  it("groups flips into unordered pairs, counting either direction", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 100 }),
      flip({ tileId: "t-2", fromOwner: "p2", toOwner: "p1", at: 200 })
    ];
    const wars = computeWars(flips, new Set(), "barbarian-1");
    expect(wars).toEqual([{ playerA: "p1", playerB: "p2", tileFlips24h: 2, tilesContested24h: 2, lastFlipAt: 200 }]);
  });

  it("counts every flip for intensity but each tile once for tiles contested", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 100 }),
      flip({ tileId: "t-1", fromOwner: "p2", toOwner: "p1", at: 200 }),
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 300 })
    ];
    expect(computeWars(flips, new Set(), "barbarian-1")).toEqual([{ playerA: "p1", playerB: "p2", tileFlips24h: 3, tilesContested24h: 1, lastFlipAt: 300 }]);
  });

  it("excludes pairs with an active alliance", () => {
    const flips = [flip({ fromOwner: "p1", toOwner: "p2" })];
    const allied = alliancePairKeySet([{ playerA: "p1", playerB: "p2" }]);
    expect(computeWars(flips, allied, "barbarian-1")).toEqual([]);
  });

  it("ignores flips onto/off neutral land", () => {
    const flips = [flip({ fromOwner: undefined, toOwner: "p1" })];
    expect(computeWars(flips, new Set(), "barbarian-1")).toEqual([]);
  });

  it("excludes flips involving the barbarian system player", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "barbarian-1", toOwner: "p1", at: 100 }),
      flip({ tileId: "t-2", fromOwner: "p1", toOwner: "barbarian-1", at: 200 })
    ];
    expect(computeWars(flips, new Set(), "barbarian-1")).toEqual([]);
  });
});

describe("computeTerritoryMomentum", () => {
  it("computes gains, losses, and net per player", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: undefined, toOwner: "p1" }),
      flip({ tileId: "t-2", fromOwner: "p1", toOwner: "p2" }),
      flip({ tileId: "t-3", fromOwner: "p2", toOwner: "p1" })
    ];
    const momentum = computeTerritoryMomentum(flips);
    const byPlayer = Object.fromEntries(momentum.map((m) => [m.playerId, m]));
    expect(byPlayer.p1).toEqual({ playerId: "p1", tilesGained24h: 2, tilesLost24h: 1, net24h: 1 });
    expect(byPlayer.p2).toEqual({ playerId: "p2", tilesGained24h: 1, tilesLost24h: 1, net24h: 0 });
  });

  it("counts distinct tiles, not flips, when a tile changes hands repeatedly", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 1 }),
      flip({ tileId: "t-1", fromOwner: "p2", toOwner: "p1", at: 2 }),
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 3 })
    ];
    const byPlayer = Object.fromEntries(computeTerritoryMomentum(flips).map((m) => [m.playerId, m]));
    // p1 held it, lost it, retook it and lost it again: p2 ends up with it.
    expect(byPlayer.p1).toEqual({ playerId: "p1", tilesGained24h: 1, tilesLost24h: 1, net24h: -1 });
    expect(byPlayer.p2).toEqual({ playerId: "p2", tilesGained24h: 1, tilesLost24h: 1, net24h: 1 });
  });

  // Regression (2026-11-01 feed: 475 tiles gained, 0 lost, net +47,356): a
  // barbarian walk logs every step onto a tile but never the release of the
  // tile it left, so the same tile repeatedly flips *to* one owner with no
  // logged loss in between. Net must stay per-tile, not per-flip.
  it("does not inflate net when a tile repeatedly flips to the same owner with no logged loss", () => {
    const flips = [1, 2, 3, 4, 5].flatMap((step) => [
      flip({ tileId: "t-1", fromOwner: undefined, toOwner: "walker", at: step * 10 }),
      flip({ tileId: "t-2", fromOwner: undefined, toOwner: "walker", at: step * 10 + 5 })
    ]);
    const [walker] = computeTerritoryMomentum(flips);
    expect(walker).toEqual({ playerId: "walker", tilesGained24h: 2, tilesLost24h: 0, net24h: 2 });
  });

  it("keeps every player's |net| within distinct tiles gained + lost", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 1 }),
      flip({ tileId: "t-1", fromOwner: undefined, toOwner: "p2", at: 2 }),
      flip({ tileId: "t-1", fromOwner: undefined, toOwner: "p2", at: 3 }),
      flip({ tileId: "t-2", fromOwner: "p2", toOwner: "p1", at: 4 }),
      flip({ tileId: "t-2", fromOwner: "p2", toOwner: "p1", at: 5 })
    ];
    for (const entry of computeTerritoryMomentum(flips)) {
      expect(Math.abs(entry.net24h)).toBeLessThanOrEqual(entry.tilesGained24h + entry.tilesLost24h);
    }
    const byPlayer = Object.fromEntries(computeTerritoryMomentum(flips).map((m) => [m.playerId, m]));
    expect(byPlayer.p1?.net24h).toBe(0);
    expect(byPlayer.p2?.net24h).toBe(0);
  });

  it("only credits the last logged owner if live tile state says they still hold it", () => {
    // p1 expanded onto three tiles; two later decayed back to neutral through an unlogged path.
    const flips = ["t-1", "t-2", "t-3"].map((tileId, index) => flip({ tileId, fromOwner: undefined, toOwner: "p1", at: index }));
    const live = new Map<string, string | undefined>([["t-1", "p1"], ["t-2", undefined], ["t-3", "p2"]]);
    const [p1] = computeTerritoryMomentum(flips, { currentOwnerOf: (tileId) => live.get(tileId) });
    expect(p1).toEqual({ playerId: "p1", tilesGained24h: 3, tilesLost24h: 0, net24h: 1 });
  });

  it("drops the barbarian system player's row when excludeBarbarianId is given, keeping its rivals' side", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: undefined, toOwner: "barbarian-1", at: 1 }),
      flip({ tileId: "t-2", fromOwner: "barbarian-1", toOwner: "p1", at: 2 })
    ];
    const momentum = computeTerritoryMomentum(flips, { excludeBarbarianId: "barbarian-1" });
    expect(momentum.map((m) => m.playerId)).toEqual(["p1"]);
    expect(momentum[0]).toEqual({ playerId: "p1", tilesGained24h: 1, tilesLost24h: 0, net24h: 1 });
  });
});

describe("computeBiggestSwing24h", () => {
  it("returns null with no flips", () => {
    expect(computeBiggestSwing24h([])).toBeNull();
  });

  it("returns the player who lost the most tiles with the flip time window", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 100 }),
      flip({ tileId: "t-2", fromOwner: "p1", toOwner: "p2", at: 500 }),
      flip({ tileId: "t-3", fromOwner: "p3", toOwner: "p2", at: 300 })
    ];
    expect(computeBiggestSwing24h(flips)).toEqual({ playerId: "p1", tilesLost: 2, netTilesLost: 2, windowStart: 100, windowEnd: 500 });
  });
});

describe("computeBiggestSwing24h net ranking", () => {
  // Owner, 2026-12-14: an empire that lost the most tiles but took more
  // than it lost is not the day's heaviest defeat.
  it("names the biggest net loser, not the biggest gross loser", () => {
    const flips = [
      ...["a", "b", "c", "d"].map((id, index) => flip({ tileId: `lost-${id}`, fromOwner: "churner", toOwner: "p2", at: 100 + index })),
      ...["e", "f", "g", "h", "i"].map((id, index) => flip({ tileId: `won-${id}`, fromOwner: undefined, toOwner: "churner", at: 200 + index })),
      flip({ tileId: "core-1", fromOwner: "shrinker", toOwner: "p2", at: 300 }),
      flip({ tileId: "core-2", fromOwner: "shrinker", toOwner: "p2", at: 301 })
    ];
    expect(computeBiggestSwing24h(flips)).toMatchObject({ playerId: "shrinker", tilesLost: 2, netTilesLost: 2 });
  });

  it("returns null when nobody ended the window smaller", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 100 }),
      flip({ tileId: "t-2", fromOwner: "p2", toOwner: "p1", at: 200 })
    ];
    expect(computeBiggestSwing24h(flips)).toBeNull();
  });

  it("does not count a tile the live map says they no longer hold as won back", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 100 }),
      flip({ tileId: "t-2", fromOwner: "p2", toOwner: "p1", at: 200 })
    ];
    // p2 has since retaken t-2 through a path the log never saw.
    expect(computeBiggestSwing24h(flips, undefined, () => "p2")).toMatchObject({ playerId: "p1", netTilesLost: 1 });
  });
});

describe("computeBiggestSwing24h garrisoned losses", () => {
  it("counts distinct settled tiles among the loser's losses", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 100, wasSettled: true }),
      flip({ tileId: "t-1", fromOwner: "p2", toOwner: "p1", at: 150, wasSettled: false }),
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 200, wasSettled: true }),
      flip({ tileId: "t-2", fromOwner: "p1", toOwner: "p2", at: 300, wasSettled: false }),
      flip({ tileId: "t-3", fromOwner: "p1", toOwner: "p2", at: 400, wasSettled: true })
    ];
    expect(computeBiggestSwing24h(flips)).toEqual({ playerId: "p1", tilesLost: 3, netTilesLost: 3, garrisonedTilesLost: 2, windowStart: 100, windowEnd: 400 });
  });

  it("leaves the count out while any loss predates the wasSettled field", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "p1", toOwner: "p2", at: 100, wasSettled: true }),
      flip({ tileId: "t-2", fromOwner: "p1", toOwner: "p2", at: 200 })
    ];
    expect(computeBiggestSwing24h(flips)).not.toHaveProperty("garrisonedTilesLost");
  });
});

describe("computeBiggestSwing24h barbarian exclusion", () => {
  it("never reports the barbarian system player as the biggest defeat when excluded", () => {
    const flips = [
      flip({ tileId: "t-1", fromOwner: "barbarian-1", toOwner: "p1", at: 1 }),
      flip({ tileId: "t-2", fromOwner: "barbarian-1", toOwner: "p1", at: 2 }),
      flip({ tileId: "t-3", fromOwner: "p2", toOwner: "p1", at: 3 })
    ];
    expect(computeBiggestSwing24h(flips)?.playerId).toBe("barbarian-1");
    expect(computeBiggestSwing24h(flips, "barbarian-1")?.playerId).toBe("p2");
  });
});

describe("computeFrontlineHotspots", () => {
  it("groups by tile and sorts by flip count, capping at top 20", () => {
    const flips = [
      flip({ tileId: "hot", x: 5, y: 5, fromOwner: "p1", toOwner: "p2", at: 1 }),
      flip({ tileId: "hot", x: 5, y: 5, fromOwner: "p2", toOwner: "p1", at: 2 }),
      flip({ tileId: "cold", x: 9, y: 9, fromOwner: "p1", toOwner: "p3", at: 3 })
    ];
    const hotspots = computeFrontlineHotspots(flips);
    expect(hotspots[0]).toEqual({ tileId: "hot", x: 5, y: 5, flips24h: 2, contestedBy: ["p1", "p2"], manpowerLost24h: 0 });
    expect(hotspots[1]!.tileId).toBe("cold");
  });

  it("sums manpower lost at each tile's coordinates from the combat manpower log", () => {
    const flips = [
      flip({ tileId: "hot", x: 5, y: 5, fromOwner: "p1", toOwner: "p2", at: 1 }),
      flip({ tileId: "hot", x: 5, y: 5, fromOwner: "p2", toOwner: "p1", at: 2 }),
      flip({ tileId: "cold", x: 9, y: 9, fromOwner: "p1", toOwner: "p3", at: 3 })
    ];
    const combatManpowerLog = [
      { attackerId: "p1", defenderId: "p2", attackerWon: true, manpowerLoss: 12, x: 5, y: 5, at: 1 },
      { attackerId: "p2", defenderId: "p1", attackerWon: false, manpowerLoss: 8.4, x: 5, y: 5, at: 2 },
      { attackerId: "p1", defenderId: "p3", attackerWon: true, manpowerLoss: 3, x: 9, y: 9, at: 3 },
      { attackerId: "p9", defenderId: undefined, attackerWon: true, manpowerLoss: 100, x: 40, y: 40, at: 4 }
    ];
    const hotspots = computeFrontlineHotspots(flips, combatManpowerLog);
    expect(hotspots[0]).toEqual({ tileId: "hot", x: 5, y: 5, flips24h: 2, contestedBy: ["p1", "p2"], manpowerLost24h: 20 });
    expect(hotspots[1]).toEqual({ tileId: "cold", x: 9, y: 9, flips24h: 1, contestedBy: ["p1", "p3"], manpowerLost24h: 3 });
  });

  it("excludes flips involving the barbarian system player when excludeBarbarianId is given", () => {
    const flips = [
      flip({ tileId: "frontier", x: 5, y: 5, fromOwner: "barbarian-1", toOwner: "p1", at: 1 }),
      flip({ tileId: "frontier", x: 5, y: 5, fromOwner: "p1", toOwner: "barbarian-1", at: 2 }),
      flip({ tileId: "real-war", x: 9, y: 9, fromOwner: "p1", toOwner: "p2", at: 3 })
    ];
    const hotspots = computeFrontlineHotspots(flips, [], "barbarian-1");
    expect(hotspots).toEqual([
      { tileId: "real-war", x: 9, y: 9, flips24h: 1, contestedBy: ["p1", "p2"], manpowerLost24h: 0 }
    ]);
  });
});
