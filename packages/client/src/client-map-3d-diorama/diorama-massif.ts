// The rock massif of the Diorama slice: a rough ridge shape carved by droplet
// erosion (diorama-erosion.ts), baked once into a grid and sampled smoothly.
// Returns how far the rock stands above the plain, and where scree settled.

import { erodeHeightGrid } from "./diorama-erosion.js";
import { fbm, ridgedFbm } from "./diorama-noise.js";
import { dioramaTileKindAt } from "./diorama-slice-map.js";

const CELLS_PER_TILE = 24;
// Tiles covered by the bake: the mountain tiles of the slice plus room for
// scree fans. Outside it the massif contributes nothing.
const MIN_X = -9;
const MIN_Z = -7;
const MAX_X = 11;
const MAX_Z = 8;
const WIDTH = (MAX_X - MIN_X) * CELLS_PER_TILE + 1;
const DEPTH = (MAX_Z - MIN_Z) * CELLS_PER_TILE + 1;
const RISE_PER_TILE = 1.4;
const SEARCH = 4;

/** Distance in tiles from a point to the nearest ground that is not mountain. */
const insideDistance = (x: number, z: number): number => {
  const tileX = Math.floor(x);
  const tileZ = Math.floor(z);
  if (dioramaTileKindAt(tileX, tileZ) !== "MOUNTAIN") return 0;
  let best = SEARCH;
  for (let dz = -SEARCH; dz <= SEARCH; dz += 1) {
    for (let dx = -SEARCH; dx <= SEARCH; dx += 1) {
      const tx = tileX + dx;
      const tz = tileZ + dz;
      if (dioramaTileKindAt(tx, tz) === "MOUNTAIN") continue;
      // Distance to the nearest point of that tile's square.
      const nearX = Math.max(tx, Math.min(x, tx + 1));
      const nearZ = Math.max(tz, Math.min(z, tz + 1));
      best = Math.min(best, Math.hypot(x - nearX, z - nearZ));
    }
  }
  return best;
};

const hash2 = (x: number, z: number, salt: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

const FACET_SIDES = 5;

/** Faceted crags: the highest of many flat-sided pyramids. Flat planes that
 *  meet in sharp creases are what make rock read as rock from above. */
const facets = (x: number, z: number, frequency: number, salt: number): number => {
  const fx = x * frequency;
  const fz = z * frequency;
  const cellX = Math.floor(fx);
  const cellZ = Math.floor(fz);
  let best = 0;
  for (let dz = -2; dz <= 2; dz += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      const cx = cellX + dx;
      const cz = cellZ + dz;
      const px = cx + hash2(cx, cz, salt);
      const pz = cz + hash2(cx, cz, salt + 1);
      const peak = 0.35 + 0.65 * hash2(cx, cz, salt + 2);
      const turn = hash2(cx, cz, salt + 3) * Math.PI * 2;
      const ox = fx - px;
      const oz = fz - pz;
      // Distance measured against an uneven polygon, so each side is a plane.
      let gauge = 0;
      for (let k = 0; k < FACET_SIDES; k += 1) {
        const angle = turn + (k / FACET_SIDES) * Math.PI * 2 + (hash2(cx + k, cz, salt + 4) - 0.5) * 0.7;
        const steepness = 0.55 + 0.9 * hash2(cx, cz + k, salt + 5);
        gauge = Math.max(gauge, (ox * Math.cos(angle) + oz * Math.sin(angle)) * steepness);
      }
      best = Math.max(best, peak - gauge * 1.0);
    }
  }
  return best;
};

type Bake = { readonly height: Float32Array; readonly sediment: Float32Array; readonly rock: Float32Array; readonly flow: Float32Array };

let baked: Bake | undefined;

const bake = (): Bake => {
  const raw = new Float32Array(WIDTH * DEPTH);
  const rock = new Float32Array(WIDTH * DEPTH);
  for (let r = 0; r < DEPTH; r += 1) {
    for (let c = 0; c < WIDTH; c += 1) {
      const x = MIN_X + c / CELLS_PER_TILE;
      const z = MIN_Z + r / CELLS_PER_TILE;
      // Warp so the foot of the rock does not follow tile edges.
      const wx = x + (fbm(x * 0.4, z * 0.4, 3, 11) - 0.5) * 1.3;
      const wz = z + (fbm(x * 0.4, z * 0.4, 3, 29) - 0.5) * 1.3;
      const inside = insideDistance(wx, wz);
      if (inside <= 0) continue;
      // One long ridge: crests are stretched along the range (east-west), with
      // saw teeth along it, so the skyline is a wall with notches, not cones.
      const crest = ridgedFbm(x * 0.2, z * 0.42, 3, 7);
      const teeth = fbm(x * 0.95, z * 0.3, 2, 61);
      const rise = Math.pow(inside, 0.8) * RISE_PER_TILE;
            const big = facets(x + crest * 0.4, z, 0.42, 11);
      const small = facets(x, z + big * 0.3, 1.1, 47);
      const shaped = rise * (0.2 + 0.45 * Math.pow(crest, 1.3) + 0.2 * teeth * teeth + 0.9 * big + 0.22 * small * big);
      const i = r * WIDTH + c;
      raw[i] = Math.max(0, shaped);
      rock[i] = 1;
    }
  }
  // Heights are in tiles; erosion works in grid cells.
  for (let i = 0; i < raw.length; i += 1) raw[i] = (raw[i] ?? 0) * CELLS_PER_TILE;
  const carved = erodeHeightGrid(raw, { width: WIDTH, depth: DEPTH, droplets: 9_000, seed: 20261214, carvable: (index) => (rock[index] ?? 0) > 0 });
  for (let i = 0; i < raw.length; i += 1) {
    carved.height[i] = (carved.height[i] ?? 0) / CELLS_PER_TILE;
    carved.sediment[i] = (carved.sediment[i] ?? 0) / CELLS_PER_TILE;
  }
  return { height: carved.height, sediment: carved.sediment, rock, flow: carved.flow };
};

const bilinear = (grid: Float32Array, x: number, z: number): number => {
  const gx = (x - MIN_X) * CELLS_PER_TILE;
  const gz = (z - MIN_Z) * CELLS_PER_TILE;
  if (gx < 0 || gz < 0 || gx >= WIDTH - 1 || gz >= DEPTH - 1) return 0;
  const cx = Math.floor(gx);
  const cz = Math.floor(gz);
  const u = gx - cx;
  const v = gz - cz;
  const i = cz * WIDTH + cx;
  return (grid[i] ?? 0) * (1 - u) * (1 - v) + (grid[i + 1] ?? 0) * u * (1 - v) + (grid[i + WIDTH] ?? 0) * (1 - u) * v + (grid[i + WIDTH + 1] ?? 0) * u * v;
};

export type DioramaMassifSample = {
  /** Height of rock and scree above the plain, in tiles. */
  readonly rise: number;
  /** 0..1 inside the rock itself. */
  readonly rock: number;
  /** 0..1 where gravel settled: fans and gully floors. */
  readonly scree: number;
};

export const dioramaMassifAt = (x: number, z: number): DioramaMassifSample => {
  baked ??= bake();
  return {
    rise: bilinear(baked.height, x, z),
    rock: bilinear(baked.rock, x, z),
    scree: Math.min(1, bilinear(baked.sediment, x, z) * 20)
  };
};

const RAVINE_FLOOR = 1.25;
const RAVINE_SPAN = 1.3;

/** Strongest run of water within about half a tile, on a log scale. */
export const dioramaRavineRaw = (x: number, z: number): number => {
  baked ??= bake();
  let best = 0;
  for (let dz = -3; dz <= 3; dz += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const reach = Math.hypot(dx, dz) * 0.15;
      // Rock rolls out from the mouth of a ravine and thins with distance.
      best = Math.max(best, Math.log1p(bilinear(baked.flow, x + dx * 0.15, z + dz * 0.15)) - reach * 1.6);
    }
  }
  return best;
};

/** 0..1 at and just below the mouths of ravines: where rock falls and collects. */
export const dioramaRavineAt = (x: number, z: number): number => Math.max(0, Math.min(1, (dioramaRavineRaw(x, z) - RAVINE_FLOOR) / RAVINE_SPAN));

export type DioramaMassifMasks = {
  readonly width: number;
  readonly depth: number;
  /** World rectangle the masks cover, in tiles. */
  readonly minX: number;
  readonly minZ: number;
  readonly sizeX: number;
  readonly sizeZ: number;
  /** RGBA floats: surface normal x and z (0..1 = -1..1), hollowness
   *  (0.5 = flat, above = hollow, below = sharp edge), water flow. Floats,
   *  because bytes band the lighting on smooth faces. */
  readonly shape: Float32Array;
  /** RGBA bytes: gravel, rock, presence of any rise, unused. */
  readonly cover: Uint8Array;
};

const byte = (value: number): number => Math.round(Math.max(0, Math.min(1, value)) * 255);

/** Per-pixel detail the mesh is too coarse to carry, baked from the carved grid.
 *  This is what makes the rock read: where it is hollow, where edges are sharp,
 *  where water ran, where gravel lies. */
export const dioramaMassifMasks = (): DioramaMassifMasks => {
  baked ??= bake();
  const { height, sediment, rock, flow } = baked;
  const shape = new Float32Array(WIDTH * DEPTH * 4);
  const unit = (value: number): number => Math.max(0, Math.min(1, value));
  const cover = new Uint8Array(WIDTH * DEPTH * 4);
  const at = (c: number, r: number): number => height[Math.max(0, Math.min(DEPTH - 1, r)) * WIDTH + Math.max(0, Math.min(WIDTH - 1, c))] ?? 0;
  const cell = 1 / CELLS_PER_TILE;
  const REACH = 4;
  for (let r = 0; r < DEPTH; r += 1) {
    for (let c = 0; c < WIDTH; c += 1) {
      const i = r * WIDTH + c;
      const here = height[i] ?? 0;
      const dx = (at(c + 1, r) - at(c - 1, r)) / (2 * cell);
      const dz = (at(c, r + 1) - at(c, r - 1)) / (2 * cell);
      const length = Math.hypot(dx, 1, dz);
      const around = (at(c + REACH, r) + at(c - REACH, r) + at(c, r + REACH) + at(c, r - REACH) + at(c + 2, r + 2) + at(c - 2, r - 2) + at(c + 2, r - 2) + at(c - 2, r + 2)) / 8;
      shape[i * 4] = unit(0.5 - (dx / length) * 0.5);
      shape[i * 4 + 1] = unit(0.5 - (dz / length) * 0.5);
      shape[i * 4 + 2] = unit(0.5 + (around - here) * 2.2);
      shape[i * 4 + 3] = unit(Math.log1p(flow[i] ?? 0) / 4.5);
      cover[i * 4] = byte((sediment[i] ?? 0) * 20);
      cover[i * 4 + 1] = byte(rock[i] ?? 0);
      cover[i * 4 + 2] = byte(here * 6);
      cover[i * 4 + 3] = 255;
    }
  }
  return { width: WIDTH, depth: DEPTH, minX: MIN_X, minZ: MIN_Z, sizeX: MAX_X - MIN_X, sizeZ: MAX_Z - MIN_Z, shape, cover };
};
