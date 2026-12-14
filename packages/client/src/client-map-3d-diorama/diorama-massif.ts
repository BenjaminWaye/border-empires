// The rock massif of the Diorama slice: a rough ridge shape carved by droplet
// erosion (diorama-erosion.ts), baked once into a grid and sampled smoothly.
// Returns how far the rock stands above the plain, and where scree settled.

import { erodeHeightGrid } from "./diorama-erosion.js";
import { fbm, ridgedFbm } from "./diorama-noise.js";
import { dioramaTileKindAt } from "./diorama-slice-map.js";

const CELLS_PER_TILE = 16;
// Tiles covered by the bake: the mountain tiles of the slice plus room for
// scree fans. Outside it the massif contributes nothing.
const MIN_X = -9;
const MIN_Z = -7;
const MAX_X = 11;
const MAX_Z = 8;
const WIDTH = (MAX_X - MIN_X) * CELLS_PER_TILE + 1;
const DEPTH = (MAX_Z - MIN_Z) * CELLS_PER_TILE + 1;
const RISE_PER_TILE = 2.1;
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

type Bake = { readonly height: Float32Array; readonly sediment: Float32Array; readonly rock: Float32Array };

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
      const crest = ridgedFbm(x * 0.3, z * 0.3, 3, 7);
      const peaks = fbm(x * 0.33, z * 0.33, 2, 61);
      const rough = fbm(x * 1.6, z * 1.6, 3, 83) - 0.5;
      const rise = Math.pow(inside, 0.85) * RISE_PER_TILE;
      const i = r * WIDTH + c;
      raw[i] = Math.max(0, rise * (0.3 + 0.85 * Math.pow(crest, 1.4) + 0.4 * peaks * peaks) + Math.min(1, inside * 2) * rough * 0.35);
      rock[i] = 1;
    }
  }
  // Heights are in tiles; erosion works in grid cells.
  for (let i = 0; i < raw.length; i += 1) raw[i] = (raw[i] ?? 0) * CELLS_PER_TILE;
  const carved = erodeHeightGrid(raw, { width: WIDTH, depth: DEPTH, droplets: 60_000, seed: 20261214, carvable: (index) => (rock[index] ?? 0) > 0 });
  for (let i = 0; i < raw.length; i += 1) {
    carved.height[i] = (carved.height[i] ?? 0) / CELLS_PER_TILE;
    carved.sediment[i] = (carved.sediment[i] ?? 0) / CELLS_PER_TILE;
  }
  return { height: carved.height, sediment: carved.sediment, rock };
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
    scree: Math.min(1, bilinear(baked.sediment, x, z) * 14)
  };
};
