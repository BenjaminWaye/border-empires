import { describe, expect, it } from "vitest";

import {
  DREAD_TOWER_ATTACK_MULT,
  SIEGE_BATTERY_ATTACK_MULT,
  SIEGE_TOWER_ATTACK_MULT,
  WORLD_HEIGHT,
  WORLD_WIDTH
} from "../config.js";
import { OUTPOST_AURA_RADIUS, SIEGE_RANGE_BY_VARIANT, siegeRangeRadius, type OutpostAuraTileFacts, type OutpostPosition, scanOutpostMult, targetOutpostMult, tileOutpostMult } from "./outpost-aura.js";

describe("tileOutpostMult — per-variant multipliers", () => {
  it("VariantMult: SIEGE_BATTERY → 1.6", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_BATTERY" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: SIEGE_BATTERY_ATTACK_MULT });
  });

  it("VariantMult: SIEGE_TOWER → 1.8", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_TOWER" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: SIEGE_TOWER_ATTACK_MULT });
  });

  it("VariantMult: DREAD_TOWER → 2.0", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "DREAD_TOWER" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: DREAD_TOWER_ATTACK_MULT });
  });

  it("VariantMult: RELAY_BEACON no longer contributes an attack aura", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      economicStructure: { ownerId: "p1", type: "RELAY_BEACON", status: "active" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: 1 });
  });

  it("VariantMult: undefined siege variant defaults to SIEGE_BATTERY mult", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: SIEGE_BATTERY_ATTACK_MULT });
  });

  it("a siege battery on a FRONTIER (unsettled) tile still contributes its attack aura", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_TOWER" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: SIEGE_TOWER_ATTACK_MULT });
  });

  it("returns 1 when the tile is not owned by the player", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "other",
      siegeBattery: { ownerId: "other", status: "active" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: 1 });
  });

  it("ignores constructing outposts", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "under_construction" },
      economicStructure: { ownerId: "p1", type: "RELAY_BEACON", status: "under_construction" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: 1 });
  });

  it("ignores non-RELAY_BEACON economic structures", () => {
    const tile: OutpostAuraTileFacts = {
      ownerId: "p1",
      economicStructure: { ownerId: "p1", type: "MILL", status: "active" }
    };
    expect(tileOutpostMult(tile, "p1")).toEqual({ mult: 1 });
  });
});

describe("scanOutpostMult — target-based aura (Siege Battery range 5)", () => {
  const tilesByKey = new Map<string, OutpostAuraTileFacts>();
  const seed = (x: number, y: number, tile: OutpostAuraTileFacts) => {
    tilesByKey.set(`${x},${y}`, tile);
  };
  const lookup = (x: number, y: number) => tilesByKey.get(`${x},${y}`);

  it("Aura1: target within radius 5 of friendly siege battery → bonus applied (origin irrelevant)", () => {
    tilesByKey.clear();
    // Siege Battery at (10, 10). Target at (14, 10) — exactly 4 tiles away (within radius 5).
    seed(10, 10, {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_BATTERY" }
    });
    // Target is at (14, 10); attacker scans around target position
    expect(scanOutpostMult("p1", 14, 10, lookup)).toBeCloseTo(SIEGE_BATTERY_ATTACK_MULT, 6);
  });

  it("Aura2: target outside any friendly aura → no bonus (mult = 1)", () => {
    tilesByKey.clear();
    seed(10, 10, {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_BATTERY" }
    });
    // Target at (16, 10) — 6 tiles from outpost, outside radius 5
    expect(scanOutpostMult("p1", 16, 10, lookup)).toBe(1);
  });

  it("Aura3: RELAY_BEACON no longer contributes an attack aura", () => {
    tilesByKey.clear();
    seed(10, 10, {
      ownerId: "p1",
      economicStructure: { ownerId: "p1", type: "RELAY_BEACON", status: "active" }
    });
    // Target at (13, 10) — 3 tiles from outpost
    expect(scanOutpostMult("p1", 13, 10, lookup)).toBe(1);
  });

  it("Aura4: SIEGE_BATTERY contributes an aura even alongside a non-contributing RELAY_BEACON", () => {
    tilesByKey.clear();
    seed(10, 10, {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_BATTERY" }
    });
    seed(11, 10, {
      ownerId: "p1",
      economicStructure: { ownerId: "p1", type: "RELAY_BEACON", status: "active" }
    });
    // Target at (12, 10) — within radius of both. SIEGE_BATTERY should win.
    expect(scanOutpostMult("p1", 12, 10, lookup)).toBeCloseTo(SIEGE_BATTERY_ATTACK_MULT, 6);
  });

  it("Aura5: enemy outpost's aura does NOT buff attacks against the enemy player's tiles", () => {
    tilesByKey.clear();
    // Player-2 has a siege battery at (10,10)
    seed(10, 10, {
      ownerId: "p2",
      siegeBattery: { ownerId: "p2", status: "active", variant: "SIEGE_BATTERY" }
    });
    // Player-1 attacks a tile at (12,10) — enemy outpost should not buff p1
    expect(scanOutpostMult("p1", 12, 10, lookup)).toBe(1);
  });

  it("Aura6: aura wraps around world edges", () => {
    tilesByKey.clear();
    // Outpost near the world edge
    seed(0, 0, {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_BATTERY" }
    });
    // Target at the wrapped edge: (WORLD_WIDTH - 1, WORLD_HEIGHT - 1) is distance 1,1 via wrapping
    expect(scanOutpostMult("p1", WORLD_WIDTH - 1, WORLD_HEIGHT - 1, lookup)).toBeCloseTo(SIEGE_BATTERY_ATTACK_MULT, 6);
    // Target at (2, 0): distance 2 from outpost, within radius 5
    expect(scanOutpostMult("p1", 2, 0, lookup)).toBeCloseTo(SIEGE_BATTERY_ATTACK_MULT, 6);
    // Target at (6, 0): distance 6 from outpost, outside radius 5
    expect(scanOutpostMult("p1", 6, 0, lookup)).toBe(1);
  });

  it("each siege tier reaches one tile further: 5 / 6 / 7, and the scan bound is the longest", () => {
    expect(SIEGE_RANGE_BY_VARIANT).toEqual({ SIEGE_BATTERY: 5, SIEGE_TOWER: 6, DREAD_TOWER: 7 });
    expect(siegeRangeRadius(undefined)).toBe(5);
    expect(OUTPOST_AURA_RADIUS).toBe(7);
  });

  it("NoSweep1: non-outpost structures (MILL) do not contribute aura", () => {
    tilesByKey.clear();
    seed(10, 10, {
      ownerId: "p1",
      economicStructure: { ownerId: "p1", type: "MILL", status: "active" }
    });
    expect(scanOutpostMult("p1", 12, 10, lookup)).toBe(1);
  });

  it("DREAD_TOWER in overlapping scenario wins over SIEGE_BATTERY and RELAY_BEACON", () => {
    tilesByKey.clear();
    seed(10, 10, {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "DREAD_TOWER" }
    });
    seed(11, 10, {
      ownerId: "p1",
      siegeBattery: { ownerId: "p1", status: "active", variant: "SIEGE_BATTERY" }
    });
    seed(12, 10, {
      ownerId: "p1",
      economicStructure: { ownerId: "p1", type: "RELAY_BEACON", status: "active" }
    });
    // Target at (13, 10) is within radius of all — DREAD_TOWER (2.0) should win
    // (RELAY_BEACON no longer contributes an aura at all)
    expect(scanOutpostMult("p1", 13, 10, lookup)).toBeCloseTo(DREAD_TOWER_ATTACK_MULT, 6);
  });
});

describe("targetOutpostMult — outpost-list iteration", () => {
  it("TOM1: single SIEGE_BATTERY within radius → correct multiplier", () => {
    const outposts: OutpostPosition[] = [
      { x: 10, y: 10, variant: "SIEGE_BATTERY" }
    ];
    // Target at (14, 10): Chebyshev distance = 4 ≤ 5
    expect(targetOutpostMult(outposts, 14, 10)).toBeCloseTo(SIEGE_BATTERY_ATTACK_MULT, 6);
  });

  it("TOM2: target outside radius → no bonus (mult = 1)", () => {
    const outposts: OutpostPosition[] = [
      { x: 10, y: 10, variant: "SIEGE_BATTERY" }
    ];
    // Target at (16, 10): Chebyshev distance = 6 > 5
    expect(targetOutpostMult(outposts, 16, 10)).toBe(1);
  });

  it("TOM4: overlapping auras — max multiplier wins", () => {
    const outposts: OutpostPosition[] = [
      { x: 10, y: 10, variant: "SIEGE_TOWER" },
      { x: 11, y: 10, variant: "SIEGE_BATTERY" }
    ];
    // Both within radius of target (12, 10): SIEGE_TOWER (1.8) beats SIEGE_BATTERY (1.6)
    expect(targetOutpostMult(outposts, 12, 10)).toBeCloseTo(SIEGE_TOWER_ATTACK_MULT, 6);
  });

  it("TOM5: DREAD_TOWER short-circuits — skips remaining outposts", () => {
    // Verify short-circuit by ensuring the result equals DREAD_TOWER_ATTACK_MULT
    // even when a higher-mult outpost isn't possible.
    const outposts: OutpostPosition[] = [
      { x: 10, y: 10, variant: "DREAD_TOWER" },
      { x: 11, y: 10, variant: "SIEGE_BATTERY" }
    ];
    // Target at (12, 10): DREAD_TOWER (2.0) wins and triggers early return.
    expect(targetOutpostMult(outposts, 12, 10)).toBeCloseTo(DREAD_TOWER_ATTACK_MULT, 6);
  });

  it("TOM6: empty outpost list → no bonus (mult = 1)", () => {
    expect(targetOutpostMult([], 10, 10)).toBe(1);
  });

  it("TOM7: world-wrap — outpost at (0, 0), target at far edge is within radius 1 via wrap", () => {
    const outposts: OutpostPosition[] = [
      { x: 0, y: 0, variant: "SIEGE_BATTERY" }
    ];
    // Chebyshev wrap: distance from (0,0) to (WORLD_WIDTH-1, WORLD_HEIGHT-1) = 1 via wrap
    expect(targetOutpostMult(outposts, WORLD_WIDTH - 1, WORLD_HEIGHT - 1)).toBeCloseTo(SIEGE_BATTERY_ATTACK_MULT, 6);
  });

  it("TOM8: SIEGE_TOWER within radius → correct multiplier", () => {
    const outposts: OutpostPosition[] = [
      { x: 10, y: 10, variant: "SIEGE_TOWER" }
    ];
    expect(targetOutpostMult(outposts, 10, 10)).toBeCloseTo(SIEGE_TOWER_ATTACK_MULT, 6);
  });
});

// Owner decision 2026-12-16: a Siege Tower reaches 6 tiles, a Dread Tower 7.
describe("per-tier siege range", () => {
  const engineAt = (variant: "SIEGE_BATTERY" | "SIEGE_TOWER" | "DREAD_TOWER") => (x: number, y: number): OutpostAuraTileFacts | undefined =>
    x === 10 && y === 10 ? { ownerId: "p1", siegeBattery: { ownerId: "p1", status: "active", variant } } : undefined;

  it("scanOutpostMult: each tier boosts out to its own range and no further", () => {
    expect(scanOutpostMult("p1", 15, 10, engineAt("SIEGE_BATTERY"))).toBeCloseTo(SIEGE_BATTERY_ATTACK_MULT, 6);
    expect(scanOutpostMult("p1", 16, 10, engineAt("SIEGE_BATTERY"))).toBe(1);
    expect(scanOutpostMult("p1", 16, 10, engineAt("SIEGE_TOWER"))).toBeCloseTo(SIEGE_TOWER_ATTACK_MULT, 6);
    expect(scanOutpostMult("p1", 17, 10, engineAt("SIEGE_TOWER"))).toBe(1);
    expect(scanOutpostMult("p1", 17, 3, engineAt("DREAD_TOWER"))).toBeCloseTo(DREAD_TOWER_ATTACK_MULT, 6);
    expect(scanOutpostMult("p1", 18, 10, engineAt("DREAD_TOWER"))).toBe(1);
  });

  it("targetOutpostMult: a far tower still counts where a nearer battery is out of range", () => {
    const outposts: OutpostPosition[] = [{ x: 10, y: 10, variant: "SIEGE_BATTERY" }, { x: 4, y: 10, variant: "DREAD_TOWER" }];
    expect(targetOutpostMult(outposts, 11, 10)).toBeCloseTo(DREAD_TOWER_ATTACK_MULT, 6);
    expect(targetOutpostMult([{ x: 10, y: 10, variant: "SIEGE_TOWER" }], 16, 10)).toBeCloseTo(SIEGE_TOWER_ATTACK_MULT, 6);
    expect(targetOutpostMult([{ x: 10, y: 10, variant: "SIEGE_BATTERY" }], 16, 10)).toBe(1);
    expect(targetOutpostMult([{ x: 10, y: 10, variant: "DREAD_TOWER" }], 17, 17)).toBeCloseTo(DREAD_TOWER_ATTACK_MULT, 6);
  });
});
