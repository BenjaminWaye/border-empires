// The rock massif of the Diorama slice: a rough ridge shape carved by droplet
// erosion (diorama-erosion.ts), baked once into a grid and sampled smoothly.
// Returns how far the rock stands above the plain, and where scree settled.

import { erodeHeightGrid } from "./diorama-erosion.js";
import { fbm, ridgedFbm } from "./diorama-noise.js";
import { dioramaLayout, dioramaRockRegion, dioramaTileKindAt, type DioramaLayout } from "./diorama-slice-map.js";

const CELLS_PER_TILE = 24;
/** Erosion droplets per tile of carved area. */
const DROPLETS_PER_TILE = 12;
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

const isMountain = (tileX: number, tileZ: number): boolean => dioramaTileKindAt(tileX, tileZ) === "MOUNTAIN";

/** Neighbours a mountain tile is joined to (the other four are their mirror). */
const SPINE_LINKS: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [1, 1], [-1, 1]];
const SPINE_LINKS_AND_SELF: ReadonlyArray<readonly [number, number]> = [[0, 0], ...SPINE_LINKS];
const SPINE_REACH = 2;
/** Half-width in tiles of the rock that stands along a spine. */
const SPINE_RADIUS = 0.78;

export type DioramaSpine = { readonly distance: number; readonly nearX: number; readonly nearZ: number };

/** Nearest point on the mountain spines: the centres of mountain tiles,
 *  joined to every neighbouring mountain tile, diagonals included. A chain of
 *  tiles is one ridge and a lone tile one peak, whatever the grid. */
export const dioramaSpineAt = (x: number, z: number): DioramaSpine => {
  const tileX = Math.floor(x);
  const tileZ = Math.floor(z);
  let best = SPINE_REACH + 1;
  let nearX = x;
  let nearZ = z;
  for (let dz = -SPINE_REACH; dz <= SPINE_REACH; dz += 1) {
    for (let dx = -SPINE_REACH; dx <= SPINE_REACH; dx += 1) {
      const tx = tileX + dx;
      const tz = tileZ + dz;
      if (!isMountain(tx, tz)) continue;
      const px = x - (tx + 0.5);
      const pz = z - (tz + 0.5);
      for (const [lx, lz] of SPINE_LINKS_AND_SELF) {
        if (!isMountain(tx + lx, tz + lz)) continue;
        const span = lx * lx + lz * lz;
        const along = span === 0 ? 0 : Math.max(0, Math.min(1, (px * lx + pz * lz) / span));
        const distance = Math.hypot(px - lx * along, pz - lz * along);
        if (distance >= best) continue;
        best = distance;
        nearX = tx + 0.5 + lx * along;
        nearZ = tz + 0.5 + lz * along;
      }
    }
  }
  return { distance: best, nearX, nearZ };
};

/** Share of the 3x3 tiles around a tile that are mountain. */
const massAround = (tileX: number, tileZ: number): number => {
  let count = 0;
  for (let dz = -1; dz <= 1; dz += 1) for (let dx = -1; dx <= 1; dx += 1) if (isMountain(tileX + dx, tileZ + dz)) count += 1;
  return count / 9;
};

/** 0..1: how thin the mountain is here. 1 on a one-tile ridge or lone peak,
 *  0 inside a broad block, blended smoothly between tile centres. */
const thinnessBlend = (x: number, z: number): number => {
  const gx = x - 0.5;
  const gz = z - 0.5;
  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const u = gx - x0;
  const v = gz - z0;
  const mass = massAround(x0, z0) * (1 - u) * (1 - v) + massAround(x0 + 1, z0) * u * (1 - v) + massAround(x0, z0 + 1) * (1 - u) * v + massAround(x0 + 1, z0 + 1) * u * v;
  const t = Math.max(0, Math.min(1, (mass - 0.35) / 0.3));
  return 1 - t * t * (3 - 2 * t);
};

/** How much a point belongs to a thin ridge or lone peak: 0..1, fading with
 *  distance from the spine over `reach` tiles. Zero around broad blocks. */
export const dioramaThinRidgeAt = (x: number, z: number, reach: number): number => {
  const spine = dioramaSpineAt(x, z);
  if (spine.distance >= reach) return 0;
  return thinnessBlend(spine.nearX, spine.nearZ) * (1 - spine.distance / reach);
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

type Bake = {
  readonly layout: DioramaLayout;
  readonly minX: number;
  readonly minZ: number;
  readonly sizeX: number;
  readonly sizeZ: number;
  readonly width: number;
  readonly depth: number;
  readonly height: Float32Array; readonly sediment: Float32Array; readonly rock: Float32Array; readonly flow: Float32Array };

let baked: Bake | undefined;

/** The carving for the current layout, made on first use. */
const carving = (): Bake => {
  if (!baked || baked.layout !== dioramaLayout()) baked = bake();
  return baked;
};

const bake = (): Bake => {
  const region = dioramaRockRegion();
  const MIN_X = region.minX;
  const MIN_Z = region.minZ;
  const sizeX = region.maxX - region.minX;
  const sizeZ = region.maxZ - region.minZ;
  const WIDTH = sizeX * CELLS_PER_TILE + 1;
  const DEPTH = sizeZ * CELLS_PER_TILE + 1;
  const raw = new Float32Array(WIDTH * DEPTH);
  const rock = new Float32Array(WIDTH * DEPTH);
  for (let r = 0; r < DEPTH; r += 1) {
    for (let c = 0; c < WIDTH; c += 1) {
      const x = MIN_X + c / CELLS_PER_TILE;
      const z = MIN_Z + r / CELLS_PER_TILE;
      // Warp so the foot of the rock does not follow tile edges.
      const wx = x + (fbm(x * 0.4, z * 0.4, 3, 11) - 0.5) * 1.3;
      const wz = z + (fbm(x * 0.4, z * 0.4, 3, 29) - 0.5) * 1.3;
      // A broad block of mountain tiles gains depth toward its middle. A thin
      // ridge or lone peak has no middle, so there rock stands along the
      // spine instead, with a ragged edge that ignores the tile squares.
      const radius = SPINE_RADIUS + (fbm(x * 1.7, z * 1.7, 2, 83) - 0.5) * 0.4;
      const spine = dioramaSpineAt(wx, wz);
      const thin = thinnessBlend(spine.nearX, spine.nearZ);
      // Where the mountain is thin the tile squares are dropped altogether,
      // or their corners would lie around the ridge as flat plates of gravel.
      const inside = insideDistance(wx, wz) * (1 - thin) + thin * Math.max(0, radius - spine.distance) * 1.7;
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
  const carved = erodeHeightGrid(raw, { width: WIDTH, depth: DEPTH, droplets: sizeX * sizeZ * DROPLETS_PER_TILE, seed: 20261214, carvable: (index) => (rock[index] ?? 0) > 0 });
  for (let i = 0; i < raw.length; i += 1) {
    carved.height[i] = (carved.height[i] ?? 0) / CELLS_PER_TILE;
    carved.sediment[i] = (carved.sediment[i] ?? 0) / CELLS_PER_TILE;
  }
  return { layout: dioramaLayout(), minX: MIN_X, minZ: MIN_Z, sizeX, sizeZ, width: WIDTH, depth: DEPTH, height: carved.height, sediment: carved.sediment, rock, flow: carved.flow };
};

const bilinear = (bake: Bake, grid: Float32Array, x: number, z: number): number => {
  const gx = (x - bake.minX) * CELLS_PER_TILE;
  const gz = (z - bake.minZ) * CELLS_PER_TILE;
  if (gx < 0 || gz < 0 || gx >= bake.width - 1 || gz >= bake.depth - 1) return 0;
  const cx = Math.floor(gx);
  const cz = Math.floor(gz);
  const u = gx - cx;
  const v = gz - cz;
  const i = cz * bake.width + cx;
  const w = bake.width;
  return (grid[i] ?? 0) * (1 - u) * (1 - v) + (grid[i + 1] ?? 0) * u * (1 - v) + (grid[i + w] ?? 0) * (1 - u) * v + (grid[i + w + 1] ?? 0) * u * v;
};

/** Gravel cover from settled sediment. A film of sediment on flat ground
 *  past the foot does not count: it settles in tile-shaped sheets there, and
 *  the scree apron already covers that ground softly. */
const screeCover = (sediment: number, rise: number): number => {
  const t = Math.max(0, Math.min(1, (rise - 0.03) / 0.12));
  return Math.min(1, sediment * 20) * t * t * (3 - 2 * t);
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
  const bake = carving();
  const rise = bilinear(bake, bake.height, x, z);
  return {
    rise,
    rock: bilinear(bake, bake.rock, x, z),
    scree: screeCover(bilinear(bake, bake.sediment, x, z), rise)
  };
};

const RAVINE_FLOOR = 1.25;
const RAVINE_SPAN = 1.3;

/** Strongest run of water within about half a tile, on a log scale. */
export const dioramaRavineRaw = (x: number, z: number): number => {
  const bake = carving();
  let best = 0;
  for (let dz = -3; dz <= 3; dz += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const reach = Math.hypot(dx, dz) * 0.15;
      // Rock rolls out from the mouth of a ravine and thins with distance.
      best = Math.max(best, Math.log1p(bilinear(bake, bake.flow, x + dx * 0.15, z + dz * 0.15)) - reach * 1.6);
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
  const { height, sediment, rock, flow, width: WIDTH, depth: DEPTH, minX, minZ, sizeX, sizeZ } = carving();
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
      cover[i * 4] = byte(screeCover(sediment[i] ?? 0, here));
      cover[i * 4 + 1] = byte(rock[i] ?? 0);
      cover[i * 4 + 2] = byte(here * 6);
      cover[i * 4 + 3] = 255;
    }
  }
  return { width: WIDTH, depth: DEPTH, minX, minZ, sizeX, sizeZ, shape, cover };
};
