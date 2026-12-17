// The "sculpt" of the massif rock. Game studios get stylised rock by sculpting
// a high-detail model (strata sliced into ledges, faces trimmed flat, edges
// chipped), then baking it into maps that light and colour a lighter mesh:
// cavities go dark, worn edges go pale. This file does that sculpt and bake
// procedurally, on top of the carved massif shape.

import { dioramaMassifAt } from "./diorama-massif.js";
import { fbm, smoothstep } from "./diorama-noise.js";
import { dioramaLayout, dioramaRockRegion, type DioramaLayout } from "./diorama-slice-map.js";

const BAKE_CELLS_PER_TILE = 64;
const LAYER_THICKNESS = 0.5;

const hash = (x: number, z: number, salt: number): number => {
  const h = Math.sin(x * 127.1 + z * 311.7 + salt * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

type Chip = { readonly idX: number; readonly idZ: number; readonly dx: number; readonly dz: number; readonly edge: number };

/** Nearest of scattered points: a broken piece of rock, and how far its edge is. */
const chipAt = (x: number, z: number, salt: number): Chip => {
  const cellX = Math.floor(x);
  const cellZ = Math.floor(z);
  let f1 = 8;
  let f2 = 8;
  let best: Chip = { idX: 0, idZ: 0, dx: 0, dz: 0, edge: 0 };
  for (let j = -1; j <= 1; j += 1) {
    for (let i = -1; i <= 1; i += 1) {
      const cx = cellX + i;
      const cz = cellZ + j;
      const dx = cx + hash(cx, cz, salt) - x;
      const dz = cz + hash(cx, cz, salt + 1) - z;
      const dist = Math.max(Math.abs(dx), Math.abs(dz)) * 0.7 + (Math.abs(dx) + Math.abs(dz)) * 0.3;
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        best = { idX: cx, idZ: cz, dx, dz, edge: 0 };
      } else if (dist < f2) f2 = dist;
    }
  }
  return { ...best, edge: f2 - f1 };
};

export type RockSculptSample = {
  /** Height of the sculpted rock above the plain, in tiles. */
  readonly rise: number;
  /** 0..1 shade of the stratum this point is in. */
  readonly layerTone: number;
  /** 0..1 shade of the broken piece this point is on. */
  readonly chipTone: number;
  /** 0..1 inside the rock. */
  readonly rock: number;
};

export const dioramaRockSculptAt = (x: number, z: number): RockSculptSample => {
  const massif = dioramaMassifAt(x, z);
  if (massif.rock < 0.02) return { rise: 0, layerTone: 0.5, chipTone: 0.5, rock: 0 };
  const body = smoothstep(0.08, 0.5, massif.rise);
  let rise = massif.rise;
  // Strata. Cutting real ledges along these layers was tried and dropped: the
  // steps follow the height contours, which wobble, and read as wavy bands
  // across the rock. The layers now only vary the shade very slightly.
  const t = rise / LAYER_THICKNESS + fbm(x * 0.6, z * 0.6, 2, 211) * 1.6 + x * 0.22 + z * 0.1;
  const layer = Math.floor(t);
  const within = t - layer;
  const stepped = layer + smoothstep(0.35, 0.95, within);
  rise += (stepped - t) * LAYER_THICKNESS * 0.0 * body;
  // Big and small broken pieces, each trimmed to its own flat plane, with a
  // groove where two pieces meet.
  const big = chipAt(x * 1.5, z * 1.5, 31);
  const small = chipAt(x * 5.2 + 9, z * 5.2 + 4, 57);
  const bigTone = hash(big.idX, big.idZ, 3);
  // A piece's own plane fades out toward its edge, so two pieces meet in a
  // groove at the same height and never in a jagged step (which the mesh
  // can only draw as a staircase).
  const bigIn = smoothstep(0, 0.22, big.edge);
  const smallIn = smoothstep(0, 0.25, small.edge);
  rise += body * bigIn * ((bigTone - 0.5) * 0.24 + (big.dx * (hash(big.idX, big.idZ, 4) - 0.5) + big.dz * (hash(big.idX, big.idZ, 5) - 0.5)) * 0.55);
  rise -= body * (1 - smoothstep(0, 0.1, big.edge)) * 0.05;
  rise += body * smallIn * (hash(small.idX, small.idZ, 6) - 0.5) * 0.05 - body * (1 - smoothstep(0, 0.12, small.edge)) * 0.018;
  return {
    rise: Math.max(0, rise),
    layerTone: hash(layer, 7, 8),
    chipTone: bigTone * 0.65 + hash(small.idX, small.idZ, 9) * 0.35,
    rock: massif.rock
  };
};

export type RockBake = {
  readonly layout: DioramaLayout;
  /** World rectangle the bake covers, in tiles. */
  readonly minX: number;
  readonly minZ: number;
  readonly sizeX: number;
  readonly sizeZ: number;
  readonly width: number;
  readonly depth: number;
  /** RGBA floats: normal x, normal z (0..1 = -1..1), cavity (0.5 = flat,
   *  above = hollow, below = raised edge), stratum shade. */
  readonly shape: Float32Array;
  /** RGBA floats: piece shade, rock cover, rise, unused. */
  readonly tone: Float32Array;
};

let baked: RockBake | undefined;

export const dioramaRockBake = (): RockBake => {
  if (baked && baked.layout === dioramaLayout()) return baked;
  const region = dioramaRockRegion();
  const sizeX = region.maxX - region.minX;
  const sizeZ = region.maxZ - region.minZ;
  const width = sizeX * BAKE_CELLS_PER_TILE + 1;
  const depth = sizeZ * BAKE_CELLS_PER_TILE + 1;
  const height = new Float32Array(width * depth);
  const shape = new Float32Array(width * depth * 4);
  const tone = new Float32Array(width * depth * 4);
  for (let r = 0; r < depth; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const sample = dioramaRockSculptAt(region.minX + c / BAKE_CELLS_PER_TILE, region.minZ + r / BAKE_CELLS_PER_TILE);
      const i = r * width + c;
      height[i] = sample.rise;
      shape[i * 4 + 3] = sample.layerTone;
      tone[i * 4] = sample.chipTone;
      tone[i * 4 + 1] = sample.rock;
      tone[i * 4 + 2] = sample.rise;
    }
  }
  const at = (c: number, r: number): number => height[Math.max(0, Math.min(depth - 1, r)) * width + Math.max(0, Math.min(width - 1, c))] ?? 0;
  const ring = (c: number, r: number, reach: number): number =>
    (at(c + reach, r) + at(c - reach, r) + at(c, r + reach) + at(c, r - reach) + at(c + reach, r + reach) + at(c - reach, r - reach) + at(c + reach, r - reach) + at(c - reach, r + reach)) / 8;
  const cell = 1 / BAKE_CELLS_PER_TILE;
  const unit = (value: number): number => Math.max(0, Math.min(1, value));
  for (let r = 0; r < depth; r += 1) {
    for (let c = 0; c < width; c += 1) {
      const i = r * width + c;
      const here = height[i] ?? 0;
      const dx = (at(c + 1, r) - at(c - 1, r)) / (2 * cell);
      const dz = (at(c, r + 1) - at(c, r - 1)) / (2 * cell);
      const length = Math.hypot(dx, 1, dz);
      shape[i * 4] = unit(0.5 - (dx / length) * 0.5);
      shape[i * 4 + 1] = unit(0.5 - (dz / length) * 0.5);
      // Cavity at two sizes: fine cracks and the broad shade of a gully.
      shape[i * 4 + 2] = unit(0.5 + (ring(c, r, 3) - here) * 3 + (ring(c, r, 9) - here) * 1.2);
    }
  }
  baked = { layout: dioramaLayout(), minX: region.minX, minZ: region.minZ, sizeX, sizeZ, width, depth, shape, tone };
  return baked;
};
