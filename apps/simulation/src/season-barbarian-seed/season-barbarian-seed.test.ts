import { describe, expect, it } from "vitest";
import { WORLD_HEIGHT, WORLD_WIDTH, expandManpowerCostForDistance, type TileKey } from "@border-empires/shared";
import { key, parseKey } from "@border-empires/game-domain";

import {
  BARBARIAN_SEED_MIN_DISTANCE_FROM_SPAWN,
  BARBARIAN_SEED_TARGET,
  BARBARIAN_START_SITE_PATROL_DISTANCE,
  seedBarbarianTiles,
  type BarbarianSeedInput
} from "./season-barbarian-seed.js";

const wrappedChebyshev = (ax: number, ay: number, bx: number, by: number): number => {
  const dx = Math.abs(ax - bx);
  const dy = Math.abs(ay - by);
  return Math.max(Math.min(dx, WORLD_WIDTH - dx), Math.min(dy, WORLD_HEIGHT - dy));
};

// Cheap deterministic hash in [0, 1).
const seeded01 = (a: number, b: number, seed: number): number => {
  const n = Math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
};

const baseInput = (overrides: Partial<BarbarianSeedInput> = {}): BarbarianSeedInput => ({
  spawnPositions: [],
  ownership: new Map<TileKey, string>(),
  townsByTile: new Map(),
  docksByTile: new Map(),
  worldSeed: 4242,
  terrainAt: () => "LAND",
  seeded01,
  startSites: [],
  landmassAt: () => 0,
  ...overrides
});

const startSites = [
  { x: 100, y: 100 },
  { x: 200, y: 100 },
  { x: 300, y: 200 },
  // Near the world edge, so its ring wraps.
  { x: 5, y: 310 }
];

const patrolsNear = (tiles: Set<TileKey>, site: { x: number; y: number }): Array<[number, number]> =>
  [...tiles].map((tk) => parseKey(tk)).filter(([x, y]) => wrappedChebyshev(x, y, site.x, site.y) === BARBARIAN_START_SITE_PATROL_DISTANCE);

const DISTANCE = BARBARIAN_START_SITE_PATROL_DISTANCE;

describe("seedBarbarianTiles start-site patrols", () => {
  // Regression (fast playtest run 8, pt-predator): the guide's first camp wanted about 3,200 manpower, more than a
  // new player lands with. A march claims one tile a step, each priced by its distance from home.
  it("posts it where a new player's pool pays for the land on the way", () => {
    let land = 0;
    for (let step = 1; step < DISTANCE; step += 1) land += expandManpowerCostForDistance(step);
    // An eighth or so of the 2,720 a new player lands with, leaving the rest for the fight.
    expect(land).toBeLessThan(400);
  });

  it("posts one Planetary Defense tile a short march out from every start site, topped up to the seed budget at random", () => {
    const input = baseInput({ startSites });
    const tiles = seedBarbarianTiles(input);

    for (const site of startSites) {
      expect(patrolsNear(tiles, site)).toHaveLength(1);
    }
    expect(tiles.size).toBe(BARBARIAN_SEED_TARGET);
    for (const tk of tiles) expect(input.ownership.get(tk)).toBe("barbarian-1");
  });

  // Review of PR 3417: at 13 tiles, half the starting towns had a camp within 10 tiles, the nearest 4 away.
  it("keeps clear of the towns and docks beside the start site", () => {
    const townsByTile = new Map<TileKey, unknown>(startSites.map((site) => [key(site.x + 7, site.y), {}]));
    const docksByTile = new Map<TileKey, unknown>(startSites.map((site) => [key(site.x, site.y - 6), {}]));
    const tiles = [...seedBarbarianTiles(baseInput({ startSites, townsByTile, docksByTile }))].slice(0, startSites.length).map((tk) => parseKey(tk));
    startSites.forEach((site, index) => {
      const [x, y] = tiles[index]!;
      expect(wrappedChebyshev(x, y, site.x, site.y)).toBe(DISTANCE);
      expect(wrappedChebyshev(x, y, site.x + 7, site.y)).toBeGreaterThanOrEqual(10);
      expect(wrappedChebyshev(x, y, site.x, site.y - 6)).toBeGreaterThanOrEqual(10);
    });
  });

  it("is deterministic for the same world seed", () => {
    const first = [...seedBarbarianTiles(baseInput({ startSites }))];
    const second = [...seedBarbarianTiles(baseInput({ startSites }))];
    expect(second).toEqual(first);
  });

  it("falls back to a nearby ring when the usual ring is all sea", () => {
    const site = { x: 100, y: 100 };
    const terrainAt = (x: number, y: number): string =>
      wrappedChebyshev(x, y, site.x, site.y) === BARBARIAN_START_SITE_PATROL_DISTANCE ? "SEA" : "LAND";
    const tiles = seedBarbarianTiles(baseInput({ startSites: [site], terrainAt }));
    const near = [...tiles].map((tk) => parseKey(tk)).filter(([x, y]) => {
      const distance = wrappedChebyshev(x, y, site.x, site.y);
      return distance >= BARBARIAN_START_SITE_PATROL_DISTANCE - 3 && distance <= BARBARIAN_START_SITE_PATROL_DISTANCE + 3;
    });
    expect(near.length).toBeGreaterThanOrEqual(1);
    // The sea ring closes the site in, so the nearest ring the player can walk to is the one inside it.
    expect(near.some(([x, y]) => wrappedChebyshev(x, y, site.x, site.y) === BARBARIAN_START_SITE_PATROL_DISTANCE - 1)).toBe(true);
  });

  it("never posts a patrol on a town, a dock, owned land, or close to another start site", () => {
    const site = { x: 100, y: 100 };
    // Another start site 20 tiles east: its keep-out covers part of the first site's ring.
    const neighbour = { x: 120, y: 100 };
    const blocked = new Map<TileKey, unknown>();
    for (let d = -DISTANCE; d <= DISTANCE; d += 1) blocked.set(key(site.x + d, site.y - DISTANCE), {});
    const tiles = seedBarbarianTiles(baseInput({ startSites: [site, neighbour], townsByTile: blocked }));
    const patrol = patrolsNear(tiles, site);
    expect(patrol).toHaveLength(1);
    const [px, py] = patrol[0]!;
    expect(blocked.has(key(px, py))).toBe(false);
    expect(wrappedChebyshev(px, py, neighbour.x, neighbour.y)).toBeGreaterThanOrEqual(BARBARIAN_SEED_MIN_DISTANCE_FROM_SPAWN);
  });

  it("spends the whole budget on patrols when the roster is larger than it, seeding no random tiles", () => {
    // A 10x5 grid of sites 60 apart, like a full 50-site worldgen roster.
    const fullRoster = Array.from({ length: 50 }, (_, index) => ({ x: 30 + (index % 10) * 60, y: 30 + Math.floor(index / 10) * 60 }));
    const tiles = seedBarbarianTiles(baseInput({ startSites: fullRoster }));
    expect(tiles.size).toBe(fullRoster.length);
    for (const site of fullRoster) expect(patrolsNear(tiles, site)).toHaveLength(1);
  });

  it("keeps random tiles clear of every start site", () => {
    const tiles = seedBarbarianTiles(baseInput({ startSites }));
    for (const tk of tiles) {
      const [x, y] = parseKey(tk);
      for (const site of startSites) expect(wrappedChebyshev(x, y, site.x, site.y)).toBeGreaterThanOrEqual(BARBARIAN_SEED_MIN_DISTANCE_FROM_SPAWN);
    }
  });

  it("within a ring, prefers a tile on the site's own landmass over other land", () => {
    const site = { x: 100, y: 100 };
    // Only the site and one tile of its ring are on the site's landmass; the other ring tiles are another landmass.
    const ownLandmass = (x: number, y: number): boolean => (x === 100 - DISTANCE && y === 100) || (x === site.x && y === site.y);
    const tiles = seedBarbarianTiles(baseInput({ startSites: [site], landmassAt: (x, y) => (ownLandmass(x, y) ? 0 : 1) }));
    expect(patrolsNear(tiles, site)).toEqual([[100 - DISTANCE, 100]]);
  });

  it("prefers the site's own landmass a ring further out over other land at the usual distance", () => {
    const site = { x: 100, y: 100 };
    // The usual ring is all another landmass; the site's own land starts one further out.
    const landmassAt = (x: number, y: number): number => (wrappedChebyshev(x, y, site.x, site.y) === DISTANCE ? 1 : 0);
    const tiles = seedBarbarianTiles(baseInput({ startSites: [site], landmassAt }));
    const patrol = [...tiles].map((tk) => parseKey(tk)).filter(([x, y]) => wrappedChebyshev(x, y, site.x, site.y) <= 25);
    expect(patrol).toHaveLength(1);
    expect(wrappedChebyshev(patrol[0]![0], patrol[0]![1], site.x, site.y)).toBe(DISTANCE + 1);
  });

  // Six-player playtest 2026-12-31 (pt-oldphone): the camp 13 tiles off was on the same landmass, 166 steps round a bay.
  it("posts the patrol where the player can walk, not behind mountains on the same landmass", () => {
    const site = { x: 100, y: 100 };
    // A ridge right round the world cuts the west off; the way east is open.
    const terrainAt = (x: number, y: number): string => (x === 95 || x === 400 ? "MOUNTAIN" : x > 100 + DISTANCE - 2 && x <= 100 + DISTANCE && Math.abs(y - 100) <= DISTANCE ? "SEA" : "LAND");
    for (const worldSeed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const tiles = seedBarbarianTiles(baseInput({ startSites: [site], terrainAt, worldSeed }));
      const [x] = parseKey([...tiles][0]!);
      expect(x).toBeGreaterThan(95);
      expect(x).toBeLessThan(400);
    }
  });

  it("gives a site on a small island a patrol on the nearest other land, out to 60 tiles", () => {
    const site = { x: 100, y: 100 };
    // The site's island is 7x7; the nearest other land starts 45 tiles east.
    const terrainAt = (x: number, y: number): string =>
      wrappedChebyshev(x, y, site.x, site.y) <= 3 || (x >= 145 && x <= 150 && Math.abs(y - site.y) <= 20) ? "LAND" : "SEA";
    const tiles = seedBarbarianTiles(baseInput({ startSites: [site], terrainAt, landmassAt: (x) => (x >= 145 ? 1 : 0) }));
    const distances = [...tiles].map((tk) => { const [x, y] = parseKey(tk); return wrappedChebyshev(x, y, site.x, site.y); });
    expect(Math.min(...distances)).toBe(45);
  });

  it("in a crowded cluster, falls back to 10-11 tiles from the sites rather than no patrol", () => {
    // Three sites 14 apart on a strip of land only 2 tiles wide and 50 long:
    // every land tile is within 12 of some site, but not all within 10.
    const sites = [{ x: 100, y: 100 }, { x: 114, y: 100 }, { x: 128, y: 100 }];
    const terrainAt = (x: number, y: number): string => (x >= 90 && x <= 139 && (y === 100 || y === 101) ? "LAND" : "SEA");
    const tiles = seedBarbarianTiles(baseInput({ startSites: sites, terrainAt }));
    // Only x=90 and x=138..139 are 10+ from every site, and the 12 keep-out admits none.
    const nearestSite = [...tiles].map((tk) => {
      const [x, y] = parseKey(tk);
      return Math.min(...sites.map((site) => wrappedChebyshev(x, y, site.x, site.y)));
    });
    expect(nearestSite.length).toBeGreaterThanOrEqual(2);
    expect(nearestSite.every((distance) => distance === 10 || distance === 11)).toBe(true);
  });

  it("adds no patrols when no start sites are given", () => {
    expect(seedBarbarianTiles(baseInput()).size).toBe(BARBARIAN_SEED_TARGET);
  });
});
