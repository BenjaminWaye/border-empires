import { describe, expect, it } from "vitest";
import { computeAfcBlockerKeys, type DomainTileState } from "@border-empires/game-domain";
import { WORLD_HEIGHT, WORLD_WIDTH } from "@border-empires/shared";

import { CoordGrid, toroidalChebyshevDistance, toroidalManhattanDistance, type GridCoord } from "./coord-grid.js";
import { chooseLegacySpawnPlacement } from "./spawn-placement.js";
import { afcBlockerLookup } from "./afc-blocker-mask.js";

// Bug report d96e99f7 (2026-12-14): the Sector board's landing-site probe ran
// the full spawn search on the sim thread every minute and blocked it for
// 4.4s on prod (3.8s of it reading every coord of every nearby grid cell), so
// commands timed out with SIMULATION_UNAVAILABLE.

// A coord that counts how often its position is read.
const countedCoord = (x: number, y: number, reads: { count: number }): GridCoord => ({
  get x() { reads.count += 1; return x; },
  get y() { return y; }
});

describe("CoordGrid settles whole cells from their bounds", () => {
  it("answers a dense neighbourhood without reading every coord", () => {
    const reads = { count: 0 };
    const grid = new CoordGrid(25);
    // A settled block 100 tiles square around the query point: 10,000 coords.
    for (let y = 50; y < 150; y += 1) for (let x = 250; x < 350; x += 1) grid.set(`${x},${y}`, countedCoord(x, y, reads));
    reads.count = 0; // set() reads each coord once to bucket it
    expect(grid.hasWithinChebyshev(300, 100, 50)).toBe(true);
    // Before: 3,000+ reads (each 25x25 cell scanned coord by coord from the far corner).
    expect(reads.count).toBeLessThan(50);
    reads.count = 0;
    // A small radius straddles cell edges, so some cells are read, but never more than a few cells' worth.
    expect(grid.hasWithinManhattan(300, 100, 10)).toBe(true);
    expect(reads.count).toBeLessThan(625 * 2);
  });

  it("skips cells that are wholly out of range", () => {
    const reads = { count: 0 };
    const grid = new CoordGrid(25);
    // A ring of settled tiles 30-49 tiles out: inside the scanned window for radius 20, never within it.
    for (let y = 0; y < 200; y += 1) {
      for (let x = 200; x < 400; x += 1) {
        const d = toroidalChebyshevDistance(x, y, 300, 100);
        if (d >= 30 && d < 50) grid.set(`${x},${y}`, countedCoord(x, y, reads));
      }
    }
    reads.count = 0; // set() reads each coord once to bucket it
    expect(grid.hasWithinChebyshev(300, 100, 20)).toBe(false);
    expect(reads.count).toBeLessThan(50);
  });

  it("gives the same answers as a brute-force scan, across both seams", () => {
    let seed = 12345;
    const rand = (n: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed % n;
    };
    const coords: GridCoord[] = [];
    const grid = new CoordGrid(25);
    for (let index = 0; index < 600; index += 1) {
      // Bias toward the seams so wrapping is exercised.
      const x = index % 3 === 0 ? (WORLD_WIDTH - 1 - rand(30) + WORLD_WIDTH) % WORLD_WIDTH : rand(WORLD_WIDTH);
      const y = index % 4 === 0 ? rand(20) : rand(WORLD_HEIGHT);
      coords.push({ x, y });
      grid.set(`c${index}`, { x, y });
    }
    for (let query = 0; query < 1_500; query += 1) {
      const x = rand(WORLD_WIDTH);
      const y = rand(WORLD_HEIGHT);
      const radius = [1, 4, 5, 10, 20, 26, 50, 170][query % 8]!;
      expect(grid.hasWithinChebyshev(x, y, radius)).toBe(coords.some((c) => toroidalChebyshevDistance(x, y, c.x, c.y) < radius));
      expect(grid.hasWithinManhattan(x, y, radius)).toBe(coords.some((c) => toroidalManhattanDistance(x, y, c.x, c.y) <= radius));
      expect(grid.hasWithinManhattanMatching(x, y, radius, (c) => c.x % 2 === 0)).toBe(
        coords.some((c) => toroidalManhattanDistance(x, y, c.x, c.y) <= radius && c.x % 2 === 0)
      );
    }
  });
});

describe("chooseLegacySpawnPlacement existenceOnly (landing-site probe)", () => {
  // 40x40 open land; a rival's reach covers all of it, so no viable site exists.
  const tiles: DomainTileState[] = [];
  for (let y = 0; y < 40; y += 1) for (let x = 0; x < 40; x += 1) tiles.push({ x, y, terrain: "LAND" });

  const search = (existenceOnly: boolean, reachOwnerAt: (x: number, y: number) => string | undefined) => {
    let settledChecks = 0;
    const spawn = chooseLegacySpawnPlacement({
      playerId: "__landing-site-probe__",
      tiles,
      allowRivalReachRelaxation: false,
      existenceOnly,
      hasNearbySettled: (_x, _y, radius) => {
        settledChecks += 1;
        return radius > 0;
      },
      reachOwnerAt
    });
    return { spawn, settledChecks };
  };

  it("answers a full map without the random quality passes", () => {
    const full = search(true, () => "rival");
    expect(full.spawn).toBeUndefined();
    expect(full.settledChecks).toBe(0);
    // The full search reaches the same answer only after tens of thousands of checks.
    const control = search(false, () => "rival");
    expect(control.spawn).toBeUndefined();
    expect(control.settledChecks).toBeGreaterThan(10_000);
  });

  it("agrees with the full search when a site exists", () => {
    const reach = (x: number): string | undefined => (x < 20 ? "rival" : undefined);
    expect(search(true, reach).spawn).toBeDefined();
    expect(search(false, reach).spawn).toBeDefined();
  });
});

describe("afcBlockerLookup", () => {
  it("blocks exactly the tiles computeAfcBlockerKeys does, across the seams", () => {
    const tiles: DomainTileState[] = [
      { x: 0, y: 5, terrain: "LAND", afc: { ownerId: "p" } } as unknown as DomainTileState,
      { x: WORLD_WIDTH - 1, y: 0, terrain: "LAND", naturalWonder: "x" } as unknown as DomainTileState,
      { x: 50, y: 50, terrain: "LAND", resource: "FARM" },
      { x: 60, y: 60, terrain: "LAND", town: { type: "MARKET", populationTier: "TOWN" } } as DomainTileState,
      { x: 70, y: 70, terrain: "LAND" }
    ];
    const keys = computeAfcBlockerKeys(tiles);
    const blocks = afcBlockerLookup(tiles);
    for (let y = 0; y < WORLD_HEIGHT; y += 1) {
      for (let x = 0; x < WORLD_WIDTH; x += 1) expect(blocks(x, y)).toBe(keys.has(`${x},${y}`));
    }
  });
});
