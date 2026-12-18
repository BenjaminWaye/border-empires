import { describe, expect, it } from "vitest";
import { SIPHON_UNTIL_CANCELLED_ENDS_AT } from "@border-empires/shared";
import { siphonDrainTowerTile, tileIsSiphonDrained } from "./client-siphon-drain.js";
import { FLICKER_MS, SPARK_POINTS, currentJag, currentPointCount, currentPulse, flickerPattern, sparkPoints } from "./client-siphon-drain-bolts.js";

describe("Siphon drain rules", () => {
  it("treats a live stamp as drained and reads its caster tower", () => {
    const tile = { sabotage: { ownerId: "caster", endsAt: SIPHON_UNTIL_CANCELLED_ENDS_AT, outputMultiplier: 0, observatoryTileKey: "12,7" } };
    expect(tileIsSiphonDrained(tile, 1_000)).toBe(true);
    expect(siphonDrainTowerTile(tile)).toEqual({ x: 12, y: 7 });
    expect(tileIsSiphonDrained({ sabotage: { ownerId: "c", endsAt: 500, outputMultiplier: 0 } }, 1_000)).toBe(false);
    expect(siphonDrainTowerTile({ sabotage: { ownerId: "c", endsAt: 5_000, outputMultiplier: 0 } })).toBeUndefined();
  });
});

describe("Siphon electricity shapes", () => {
  it("pins a current to the tile and the tower base, zigzagging only in between", () => {
    const count = currentPointCount(4);
    expect(currentJag(0, count, 3, 1)).toBe(0);
    expect(currentJag(count - 1, count, 3, 1)).toBe(0);
    const middle = Array.from({ length: count - 2 }, (_, i) => currentJag(i + 1, count, 3, 1));
    expect(middle.some((jag) => jag !== 0)).toBe(true);
    expect(Math.max(...middle.map(Math.abs))).toBeLessThanOrEqual(0.09);
  });

  it("holds one jag pattern for a flicker, then can change", () => {
    expect(flickerPattern(1_000, 5)).toBe(flickerPattern(1_000 + FLICKER_MS / 3, 5));
    const patterns = new Set(Array.from({ length: 40 }, (_, i) => flickerPattern(i * FLICKER_MS, 5)));
    expect(patterns.size).toBeGreaterThan(1);
  });

  it("sends brightness packets towards the tower over time", () => {
    const values = Array.from({ length: 50 }, (_, i) => currentPulse(i * 0.1, 0));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0.4);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    // The brightest spot moves further along (towards the tower) as time passes.
    const peakAt = (nowMs: number) => { let best = 0; for (let i = 0; i < 17; i += 1) if (currentPulse(i * 0.1, nowMs) > currentPulse(best * 0.1, nowMs)) best = i; return best; };
    expect(peakAt(200)).toBeGreaterThan(peakAt(0));
  });

  it("keeps every spark inside its tile", () => {
    for (let bolt = 0; bolt < 3; bolt += 1) {
      const points = sparkPoints(42, bolt, 12_345);
      expect(points).toHaveLength(SPARK_POINTS);
      for (const p of points) {
        expect(Math.abs(p.x)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(p.z)).toBeLessThanOrEqual(0.5);
      }
    }
  });
});
