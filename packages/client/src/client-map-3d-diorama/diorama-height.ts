// Continuous sculpted height for the Diorama slice. The tile map only decides
// what kind of land is where; this turns it into one smooth surface with no
// tile steps: rolling grass, a beach that slopes into the sea, a rock massif.
// Ground is levelled under every building so models stand on the surface
// (owner rule: no model sunk into the ground).

import { dioramaMassifAt, dioramaThinRidgeAt } from "./diorama-massif.js";
import { fbm, smoothstep } from "./diorama-noise.js";
import { dioramaBuildings, dioramaTileKindAt, type DioramaTileKind } from "./diorama-slice-map.js";

export const DIORAMA_SEA_LEVEL = 0;
export const DIORAMA_GRASS_HEIGHT = 0.16;
const SEA_FLOOR_HEIGHT = -1.5;

type Field = (kind: DioramaTileKind) => number;

const landField: Field = (kind) => (kind === "SEA" ? 0 : 1);
const sandField: Field = (kind) => (kind === "SAND" ? 1 : 0);
const mountainField: Field = (kind) => (kind === "MOUNTAIN" ? 1 : 0);
const forestField: Field = (kind) => (kind === "FOREST" ? 1 : 0);

/** Box-blurred field value at a tile centre. */
const blurredTile = (field: Field, tileX: number, tileZ: number, radius: number): number => {
  let sum = 0;
  let count = 0;
  for (let dz = -radius; dz <= radius; dz += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const weight = dx === 0 && dz === 0 ? 2 : 1;
      sum += field(dioramaTileKindAt(tileX + dx, tileZ + dz)) * weight;
      count += weight;
    }
  }
  return sum / count;
};

/** Smoothly interpolated blurred field at a world position (tile units). */
const sampleField = (field: Field, x: number, z: number, radius = 1): number => {
  const gx = x - 0.5;
  const gz = z - 0.5;
  const x0 = Math.floor(gx);
  const z0 = Math.floor(gz);
  const fx = smoothstep(0, 1, gx - x0);
  const fz = smoothstep(0, 1, gz - z0);
  const a = blurredTile(field, x0, z0, radius);
  const b = blurredTile(field, x0 + 1, z0, radius);
  const c = blurredTile(field, x0, z0 + 1, radius);
  const d = blurredTile(field, x0 + 1, z0 + 1, radius);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
};

/** Land share round a world position, weighted by a bell curve over the
 *  nearby tiles. Unlike the tile-to-tile blend above it has no flat spots at
 *  tile centres, so the shoreline it draws is one smooth curve, not a row of
 *  scallops. */
const coastField = (x: number, z: number): number => {
  const tileX = Math.floor(x);
  const tileZ = Math.floor(z);
  let sum = 0;
  let total = 0;
  for (let dz = -3; dz <= 3; dz += 1) {
    for (let dx = -3; dx <= 3; dx += 1) {
      const offX = tileX + dx + 0.5 - x;
      const offZ = tileZ + dz + 0.5 - z;
      const weight = Math.exp(-(offX * offX + offZ * offZ) / 2.2);
      sum += landField(dioramaTileKindAt(tileX + dx, tileZ + dz)) * weight;
      total += weight;
    }
  }
  return sum / total;
};

/** Share of the rock height the ground itself rises under the massif: a
 *  pedestal of scree. The rock proper is its own mesh (diorama-rock.ts). */
export const DIORAMA_ROCK_PEDESTAL = 0.3;

export type DioramaSurface = {
  readonly height: number;
  /** 0..1 weights used by the terrain shader. */
  readonly sand: number;
  readonly mountain: number;
  readonly forest: number;
  /** 0..1 where gravel settled at the foot of the rock and in its gullies. */
  readonly scree: number;
  /** Height of the foothill the ground adds here; the rock stands under it. */
  readonly foothill: number;
};

const naturalSurfaceAt = (x: number, z: number): DioramaSurface => {
  // Warp the lookup so coast and rock outlines do not follow the tile grid.
  const warpX = (fbm(x * 0.35, z * 0.35, 3, 11) - 0.5) * 1.5;
  const warpZ = (fbm(x * 0.35, z * 0.35, 3, 29) - 0.5) * 1.5;
  const wx = x + warpX;
  const wz = z + warpZ;
  const landWide = sampleField(landField, wx, wz, 2);
  const sand = sampleField(sandField, wx, wz);
  const forest = sampleField(forestField, wx, wz);

  // A gentle shelf under the shallows that falls away to the open-sea floor,
  // so the water shows a wide turquoise band before it turns deep blue.
  const landFar = sampleField(landField, wx, wz, 3);
  const seabed = -0.04 + SEA_FLOOR_HEIGHT * Math.pow(1 - smoothstep(0.02, 0.52, Math.max(landFar, landWide * 0.6)), 1.5);
  // The coast bends on a broader, calmer warp than the rest of the land.
  const coast = coastField(x + (fbm(x * 0.16, z * 0.16, 2, 11) - 0.5) * 1.6, z + (fbm(x * 0.16, z * 0.16, 2, 29) - 0.5) * 1.6);
  const shore = smoothstep(0.33, 0.53, coast);
  const roll = (fbm(x * 0.22, z * 0.22, 4, 3) - 0.5) * 0.16;
  // The beach climbs from the water to the grass in one long gentle slope;
  // rising over the short shore band instead left a ledge along the sand.
  const beachRise = smoothstep(0.3, 0.86, coast);
  let height = seabed + (DIORAMA_GRASS_HEIGHT + roll - seabed) * beachRise;

  // The rock massif is carved by erosion and baked (diorama-massif.ts).
  const massifSample = dioramaMassifAt(x, z);
  height += massifSample.rise * shore * DIORAMA_ROCK_PEDESTAL;
  const massif = massifSample.rock;
  // The land swells into foothills well before the rock, and scree banks up
  // against the cliffs, so the massif grows out of the plain. The rock mesh
  // does not ride on this: its foot is buried in it, unevenly.
  const swell = sampleField(mountainField, wx, wz, 2);
  const spurs = fbm(x * 0.55, z * 0.55, 3, 47);
  const broad = smoothstep(0.26, 0.66, swell) * 0.22 + smoothstep(0.22, 0.75, swell) * (0.16 + 0.3 * spurs);
  // A thin ridge or lone peak is too small to register in that average, so
  // its foothill is measured from its spine instead.
  const ridge = dioramaThinRidgeAt(wx, wz, 1.6);
  const thin = smoothstep(0.1, 0.7, ridge) * 0.14 + smoothstep(0.3, 0.8, ridge) * (0.06 + 0.16 * spurs);
  const foothill = shore * Math.max(broad, thin);
  height += foothill;
  // A scree apron spreads onto the plain past the foot of the rock.
  // The tile average only counts beside a broad block; beside a thin ridge
  // it would lay a tile-shaped plate of gravel on the grass.
  const broadApron = smoothstep(0.16, 0.6, sampleField(mountainField, wx, wz)) * smoothstep(0.24, 0.34, swell);
  const apron = Math.max(broadApron, smoothstep(0.35, 0.7, ridge)) * 0.42;
  return { height, sand, mountain: Math.max(massif, apron), forest, scree: massifSample.scree, foothill };
};

/** Height the ground is levelled to under a building. */
const footprintHeight = (kind: string): number => (kind === "DOCK" ? 0.07 : DIORAMA_GRASS_HEIGHT);

export const dioramaSurfaceAt = (x: number, z: number): DioramaSurface => {
  const natural = naturalSurfaceAt(x, z);
  let height = natural.height;
  for (const building of dioramaBuildings()) {
    const distance = Math.hypot(x - (building.x + 0.5), z - (building.z + 0.5));
    const level = 1 - smoothstep(building.footprintRadius, building.footprintRadius + 0.9, distance);
    if (level > 0) height += (footprintHeight(building.kind) - height) * level;
    if (building.kind === "DOCK") {
      // A dock has to meet the sea: cut a small bay just east of its quay.
      const east = x - (building.x + 0.5);
      const bay = smoothstep(0.62, 1.15, east) * (1 - smoothstep(0.7, 1.5, Math.abs(z - (building.z + 0.5))));
      height = Math.min(height, height + (-0.3 - height) * bay);
    }
  }
  return { ...natural, height };
};

export const dioramaHeightAt = (x: number, z: number): number => dioramaSurfaceAt(x, z).height;
